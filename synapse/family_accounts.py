"""Модуль Synapse: три действия с аккаунтами для админ-бота. Больше бот в Synapse не может ничего.

Обычный путь – админское API и постоянный ключ администратора, а с ним можно читать и менять весь сервер. Здесь только:
новый пароль, отключить устройство, закрыть аккаунт. Писать прямо в базу нельзя: Synapse держит входы в памяти.
Наружу путь не выходит: его знает только внутренний порт 8081 router. Внутренности Synapse (_hs) могут поменяться
с новой версией – это поймает tests/people.mjs.
"""
import hmac
import logging

from synapse.api.errors import SynapseError
from synapse.module_api import DirectServeJsonResource, ModuleApi, parse_json_object_from_request
from synapse.types import create_requester

logger = logging.getLogger(__name__)


class Accounts:
    def __init__(self, config, api: ModuleApi):
        api.register_web_resource("/_family/account", AccountResource(api, config["key"]))


class AccountResource(DirectServeJsonResource):
    def __init__(self, api, key):
        super().__init__(clock=api._hs.get_clock())
        self.api, self.hs, self.key = api, api._hs, key.encode()

    async def _async_render_POST(self, request):
        given = request.getHeader(b"X-Family-Key") or b""
        if len(self.key) < 32 or not hmac.compare_digest(given, self.key):
            raise SynapseError(403, "key")
        body = parse_json_object_from_request(request)
        user, action = body.get("user"), body.get("action")
        info = await self.hs.get_datastores().main.get_user_by_id(user) if isinstance(user, str) and self.api.is_mine(user) else None
        # Служебные аккаунты (звонки) и уже закрытые – не люди.
        if not info or info.is_deactivated or info.is_guest or info.appservice_id or info.user_type:
            raise SynapseError(404, "user")
        if action == "password":
            password = body.get("password")
            if not isinstance(password, str) or len(password) < 10:
                raise SynapseError(400, "password")
            # Где уже вошли, остаются: ключи переписки лежат на этих устройствах.
            await self.hs.get_set_password_handler().set_password(user, await self.hs.get_auth_handler().hash(password), logout_devices=False)
        elif action == "device":
            devices = await self.hs.get_datastores().main.get_devices_by_user(user)
            if body.get("device") not in devices:
                raise SynapseError(404, "device")
            await self.hs.get_device_handler().delete_devices(user, [body["device"]])
        elif action == "close":
            await self.hs.get_deactivate_account_handler().deactivate_account(
                user, erase_data=False, requester=create_requester(user), by_admin=True)
        else:
            raise SynapseError(400, "action")
        logger.info("Админ-бот: %s", action)   # без имени
        return 200, {}
