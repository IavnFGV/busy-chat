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
| admin-bot | Administration through Telegram: invitations, people, health. Optional |
| Element Web | Chat in the browser, in [our own design](docs/branding.md) (in Russian) |
| router (nginx) | One entrance for all parts |

## Connect
1. Ask the owner for an invitation link. A normal one works for one person for 24 hours.
2. Open it on a phone or a computer and choose a username and a password. The username uses lowercase Latin letters and
   cannot be changed later. The name people see in the chat can be changed at any time.
3. Computer: you are in the chat right away. Phone: the page shows what to do next. Install **Element X**, tap "Sign in",
   enter the chat address (the page has a copy button), then the username and password. Element X itself cannot create an
   account here.
4. **Save the recovery key** when the app offers it. Without it and without a second device old messages are lost.

![Invitation page in Russian: name, username, password and the button that creates the account](docs/images/invite.png)

## Add a person
**Through Telegram.** Write "add" to the bot: it sends a message in Russian with a link, forward it. The link works for one
person for 24 hours. A button makes one for a family: five people, 7 days. When the person creates an account, the bot
tells you the username.
The bot answers only the owner. How to turn it on: [docs/operations.md](docs/operations.md#бот-приглашений) (in Russian).

Or tap "Управление" (Manage) next to the message field: a page opens with one big button. From there you can send, copy or
turn off the link. The page is in Russian.

The same page has **"Люди в чате"** (people): who signed in and when, disconnect a lost phone, set a new password, close an
account. And **"Всё ли работает"** (health): messages, calls, disk space, the last backup.

![Admin bot page in Russian: three sections, a person with their devices, the state of the chat](docs/images/admin-page.png)

**On the server**, in `/opt/dockge/stacks/busy-chat`:

```bash
scripts/invite.sh              # a link for 1 person and 24 hours
scripts/invite.sh 5 7          # for 5 people and 7 days
scripts/invite.sh list         # how many people joined and how much time is left
scripts/invite.sh off <code>   # close a code or a link
```

The command prints a ready message in Russian: send it to your family. Nobody can register without an invitation.

To add a person yourself: `scripts/add-user.sh maria`. The password is shown once.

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
Starts a separate chat, checks the design, the invitation link and the bot (with a fake Telegram), signs in, sends a file, makes a call between two browsers, backs up and restores.
`BROWSERS=1 tests/run.sh` checks the chat in Firefox and WebKit; it needs `npx playwright install --with-deps firefox webkit`.

## What the server talks to
- Notifications: through Element's service, then Google or Apple. They carry no message text.
- Telegram: the admin bot, if it is on. Its page loads one file from telegram.org, the Mini App script.
- It does not connect to other Matrix servers and sends no statistics.

## Licence
[AGPL-3.0](LICENSE). The programs inside have their own licences, the Onest font is under the [OFL](brand/public/fonts/OFL.txt).
Based on the open source code of Element. Not affiliated with Element.
