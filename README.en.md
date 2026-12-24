# Busy Chat

[Русский](README.md)

A family chat on your own server: messages, photos, videos and calls. Messages, files and calls are end-to-end
encrypted, so the server owner cannot read them. The owner can see who wrote to whom and when, names, avatars and
chat names.

In the browser the chat is called **Незабудка**, Busy Forget-me-not: "busy, but don't forget me".

| Sign-in | Chat |
| --- | --- |
| ![Sign-in screen with a blue background and a forget-me-not flower](docs/images/login.png) | ![Anna and Boris chatting about bread and milk](docs/images/chat.png) |

There is no home-made messenger here: these are existing open [Matrix](https://matrix.org) programs put together and
plugged into [infra-vps](https://github.com/IavnFGV/infra-vps).

| Part | Why |
| --- | --- |
| Synapse, PostgreSQL | Server and database |
| LiveKit, lk-jwt-service | Calls: video forwarding and room access |
| Element Web | Chat in the browser, in [our own design](docs/branding.md) (in Russian) |
| router (nginx) | One entrance for all parts |

## Connect
1. Android or iPhone: install **Element X** from the store. Computer: open the chat address in a browser.
2. When signing in, choose another server and enter the chat address, `forget-me-not-<IP with dashes>.nip.io`.
3. Sign in with the name and password you got from the owner.
4. **Save the recovery key** when the app offers it. Without it and without a second device old messages are lost.

## Add a person
On the server, in `/opt/dockge/stacks/busy-chat`:

```bash
scripts/add-user.sh maria
```

The password is shown once. There is no self-registration.

## Install
You need a server with `infra-vps`, open ports 80, 443, **7881/tcp and 7882/udp**, and about 500 MB of free memory.
GitHub Actions deploys after the checks pass. Repository secrets: `VPS_HOST`, `VPS_PORT`, `VPS_USER`, `VPS_SSH_KEY`,
`VPS_HOST_FINGERPRINT`. By hand: `deploy/deploy.sh`.

Backups and moving to another server: [docs/operations.md](docs/operations.md) (in Russian).

## Check it yourself
```bash
npm ci && npx playwright install --with-deps chromium-headless-shell
tests/run.sh
```
Starts a separate chat, checks the design, signs in, sends a file, makes a call between two browsers, backs up and restores.

## What the server talks to
- Notifications: through Element's service, then Google or Apple. They carry no message text.
- It does not connect to other Matrix servers and sends no statistics.

## Licence
[AGPL-3.0](LICENSE). The programs inside have their own licences, the Onest font is under the [OFL](brand/public/fonts/OFL.txt).
Based on the open source code of Element. Not affiliated with Element.
