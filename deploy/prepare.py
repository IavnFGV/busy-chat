#!/usr/bin/env python3
"""Готовит секреты и настройки стека в каталоге данных. Повторный запуск безопасен.

Секреты создаются один раз и потом только читаются: они входят в копию и
переезжают вместе с данными. Настройки каждый раз собираются заново из config/*.tmpl.
"""
import base64
import hashlib
import json
import os
import re
import secrets
import string
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "admin"))
from invites import accounts_key, bot_password  # noqa: E402

SERVER_NAME = "forget-me-not"  # часть каждого аккаунта: менять нельзя
SECRETS = ["postgres_password", "registration_shared_secret", "macaroon_secret_key",
           "form_secret", "livekit_secret", "lk_as_token", "lk_hs_token"]


def read_env(path):
    values = {}
    if path.exists():
        for line in path.read_text().splitlines():
            m = re.match(r"^\s*([A-Z0-9_]+)=(.*)$", line)
            if m:
                values[m[1]] = m[2].strip().strip("'\"")
    return values


def public_address():
    """Адреса чата и странички админ-бота, как у infra-vps-register: из карточек и /etc/default/infra-vps-node."""
    node = {**read_env(Path("/etc/default/infra-vps-node")), **os.environ}
    ip = node.get("SERVER_PUBLIC_IP")
    if not ip:
        sys.exit("SERVER_PUBLIC_IP неизвестен: нет /etc/default/infra-vps-node (bootstrap infra-vps)")
    def host(name, override):
        card = read_env(ROOT / "infra" / name)
        return os.environ.get(override) or card.get("DOMAIN") or string.Template(
            card["DOMAIN_TEMPLATE"]).substitute(SERVER_PUBLIC_IP=ip, SERVER_PUBLIC_IP_DASHED=ip.replace(".", "-"))
    return ip, host("service.env", "BUSY_CHAT_PUBLIC_HOST"), host("admin.env", "BUSY_CHAT_ADMIN_HOST")


def write(path, text, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    # Перезапись на месте: одиночный файл, смонтированный в контейнер, держит inode.
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.chmod(path, mode)


def bot_settings():
    """Токен админ-бота и ID владельца из deploy/secrets.env. Не вышло – бот выключен, чат ставится как обычно."""
    values = {**read_env(ROOT / "deploy/secrets.env"), **os.environ}
    out = []
    for name in ("ADMIN_BOT_TOKEN", "ADMIN_BOT_OWNER_ID"):
        value = values.get(name, "")
        if value.startswith("enc:"):   # как deploy/render-env.sh в ops-agent
            key = os.environ.get("INFRA_MASTER_KEY_FILE", "/opt/infra-secrets/master.key")
            run = subprocess.run(["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-base64", "-A", "-pass", f"file:{key}"],
                                 input=value[4:].encode(), capture_output=True)
            if run.returncode:
                return None, f"{name} не расшифровать ключом {key}"
            value = run.stdout.decode(errors="replace").strip()
        out.append(value)
    if not all(out):
        return None, "в deploy/secrets.env нет токена или ID владельца"
    if not re.fullmatch(r"\d+:[\w-]+", out[0], re.ASCII) or not re.fullmatch(r"\d+", out[1], re.ASCII):
        return None, "токен или ID владельца не похожи на настоящие"
    network = os.environ.get("EGRESS_NETWORK", "egress-busy-chat-admin-bot")
    run = subprocess.run(["docker", "network", "inspect", network, "--format", "{{.Internal}}"], capture_output=True, text=True)
    if run.stdout.strip() != "true":
        return None, f"нет закрытой сети {network}: сначала выпустите infra-vps"
    return out, "включён"


def make_cert(host, folder, name):
    """Свой центр сертификации и сертификат для host; ключ центра сразу выбрасывается."""
    ec = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"]
    with tempfile.TemporaryDirectory() as tmp:
        ext = Path(tmp) / "ext"
        ext.write_text(f"subjectAltName=DNS:{host}\nbasicConstraints=critical,CA:FALSE\n")
        for cmd in (
            ["req", "-x509", *ec, "-days", "7300", "-subj", f"/CN=busy-chat CA {host}",
             "-addext", "keyUsage=critical,keyCertSign,cRLSign",   # без этого Python 3.13 такой центр не примет
             "-keyout", f"{tmp}/ca.key", "-out", str(folder / f"{name}-ca.crt")],
            ["req", *ec, "-subj", f"/CN={host}", "-keyout", str(folder / f"{name}.key"), "-out", f"{tmp}/csr"],
            ["x509", "-req", "-in", f"{tmp}/csr", "-CA", str(folder / f"{name}-ca.crt"), "-CAkey", f"{tmp}/ca.key",
             "-CAserial", f"{tmp}/srl", "-CAcreateserial", "-days", "7300", "-extfile", str(ext), "-out", str(folder / f"{name}.crt")],
        ):
            subprocess.run(["openssl", *cmd], check=True, capture_output=True, cwd=tmp)
    (folder / f"{name}.key").chmod(0o600)


def ensure_secrets(data):
    folder = data / "secrets"
    names = SECRETS + ["signing.key", "internal.crt", "internal.key", "internal-ca.crt"]
    missing = [n for n in names if not (folder / n).exists()]
    if missing and (data / "postgres").is_dir():
        sys.exit(f"База уже есть, а секретов не хватает: {', '.join(missing)}. "
                 "Верните их из копии (deploy/restore.sh), новые к старой базе не подойдут.")
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o700)
    for name in SECRETS:
        if name in missing:
            write(folder / name, secrets.token_hex(32))
    if "signing.key" in missing:
        seed = base64.b64encode(secrets.token_bytes(32)).decode().rstrip("=")
        write(folder / "signing.key", f"ed25519 a_{secrets.token_hex(2)} {seed}\n")
    if {"internal.crt", "internal.key", "internal-ca.crt"} & set(missing):
        make_cert(SERVER_NAME, folder, "internal")
    return {n: (folder / n).read_text() for n in names}


def main():
    data = Path(os.environ.get("BUSY_CHAT_DATA_DIR", "/srv/services/busy-chat"))
    data.mkdir(parents=True, exist_ok=True)
    ip, host, admin_host = public_address()
    sec = ensure_secrets(data)
    (data / "media").mkdir(exist_ok=True)
    (data / "backups").mkdir(exist_ok=True)
    values = {n.upper(): sec[n].strip() for n in SECRETS}
    brand = ROOT / "brand/public"   # готовые файлы бренда, их создаёт brand/gen.mjs
    values.update(SERVER_NAME=SERVER_NAME, PUBLIC_HOST=host, PUBLIC_IP=ip, ACCOUNTS_KEY=accounts_key(sec["postgres_password"]),
                  CUSTOM_THEMES=(brand / "themes.json").read_text().strip())

    cfg = data / "config"
    out = {
        "synapse/homeserver.yaml": "homeserver.yaml.tmpl",
        "synapse/log.yaml": "log.yaml.tmpl",
        "synapse/lk-jwt-registration.yaml": "lk-jwt-registration.yaml.tmpl",
        "lk-jwt/registration.yaml": "lk-jwt-registration.yaml.tmpl",
        "lk-jwt/service.env": "lk-jwt.env.tmpl",
        "livekit/livekit.yaml": "livekit.yaml.tmpl",
        "web/config.json": "element-web/config.json.tmpl",
        "router/well-known-client.json": "well-known-client.json.tmpl",
    }
    files = {}
    for target, template in out.items():
        files[target] = string.Template((ROOT / "config" / template).read_text()).substitute(values)
    files["synapse/signing.key"] = sec["signing.key"]
    files["postgres/postgres_password"] = sec["postgres_password"]
    files["router/internal.crt"] = sec["internal.crt"]
    files["lk-jwt/ca/internal-ca.crt"] = sec["internal-ca.crt"]
    files["router/internal.key"] = sec["internal.key"]
    files["router/admin-name.conf"] = f"server_name {admin_host.split(':')[0]};\n"   # по нему router отличает страничку от чата
    bot, reason = bot_settings()
    files["admin-bot/bot.json"] = json.dumps(
        {"token": bot[0], "owner": bot[1], "address": f"https://{host}", "page": f"https://{admin_host}/",
         "db_password": bot_password(sec["postgres_password"]), "accounts_key": accounts_key(sec["postgres_password"]),
         "server": SERVER_NAME} if bot else {})
    # Эти контейнеры читают не от uid 1000. Снаружи файлы закрывает сам каталог config (0700).
    public = ("web/", "router/", "postgres/")
    cfg.mkdir(exist_ok=True)
    cfg.chmod(0o700)
    for target, text in files.items():
        write(cfg / target, text, 0o644 if target.startswith(public) and not target.endswith(".key") else 0o600)

    digest = hashlib.sha256()
    for target in sorted(files):
        digest.update(target.encode() + b"\0" + files[target].encode() + b"\0")
    for path in [ROOT / "config/router/default.conf", *sorted(ROOT.glob("admin/*.py")), *sorted(ROOT.glob("synapse/*.py")),
                 *sorted(p for folder in (ROOT / "admin/page/dist", brand) for p in folder.rglob("*") if p.is_file())]:
        digest.update(str(path.relative_to(ROOT)).encode() + b"\0" + path.read_bytes() + b"\0")
    env = ROOT / ".env"
    kept = [l for l in (env.read_text().splitlines() if env.exists() else [])
            if not l.startswith(("CONFIG_HASH=", "BUSY_CHAT_DATA_DIR=", "STACK_UID=", "STACK_GID=",
                                 "COMPOSE_PROFILES="))]
    owner = data.stat()   # контейнеры работают от владельца данных, а не от зашитого номера
    write(env, "\n".join(kept + [f"STACK_UID={owner.st_uid}", f"STACK_GID={owner.st_gid}",
                                 f"BUSY_CHAT_DATA_DIR={data}",
                                 f"COMPOSE_PROFILES={'admin-bot' if bot else ''}", f"CONFIG_HASH={digest.hexdigest()[:16]}"]) + "\n")
    print(f"Настройки готовы: https://{host}, данные в {data}")
    print(f"Админ-бот: {reason if bot else 'выключен, ' + reason}")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--make-cert"]:  # для тестового стенда: --make-cert <адрес> <каталог> <имя>
        make_cert(sys.argv[2], Path(sys.argv[3]).resolve(), sys.argv[4])
    else:
        main()
