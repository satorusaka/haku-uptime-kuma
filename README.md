# Haku · Uptime Kuma

A Haku extension that shows which of your services are up, how they have been doing and what went wrong, from your own [Uptime Kuma](https://uptime.kuma.pet).

![The widgets](docs/widgets-dark.png)

- **Heartbeats** (2×2 to 2×8, 4×2 to 4×8): every service with its last 20 checks and its uptime over 24 hours. Services that are down or retrying stay on top. The rest scrolls by itself when it is too long.
- **Services headline** (1×1, 2×1, 2×2, 4×2): one line that says all is up, or what is down, why and since when.
- **One service** (2×1, 2×2, 4×2): one service's response time over a day, its last 30 checks, and its uptime.
- **Incidents** (4×2 to 4×8): the latest times a service went down, for how long and why, as many as fit.

Each service is also a sensor in Haku, with its state and its response time, so the chart and sensor widgets can show it. The widgets only show; they can't pause or change anything.

Full pages can show whether all services are up, or what is down.

## Set it up

1. In Studio, install the extension from `satorusaka/haku-uptime-kuma` and add the integration with Uptime Kuma's address, a user name and a password.
2. Sign in the way your version does:
   - **Version 2**: your user name and password. Uptime Kuma 2 has no keys for this. An account with two-factor sign-in doesn't work, and neither does a password with `"` or `\` in it.
   - **Version 3** (beta): an API key. Turn on **API and MCP** in Uptime Kuma's General settings, then add a key. Enter it as the password; the user name can be anything.

The extension connects only to that address, which is also the only place the password or key goes. It only reads. Never commit either to this repository.

The whole server is a device in Haku, with its services as parts. Each group in Uptime Kuma can be shown by itself, such as only your media services: pick the group in the widget. New, renamed and removed services show up by themselves. Paused services and groups are left out of the lists, and maintenance doesn't count as trouble.

Changes show at once, because Haku follows Uptime Kuma live. The bars of a long list move every few seconds.

## Develop

Needs Node 24. `npm install` brings [haku-sdk](https://github.com/satorusaka/Haku/blob/main/docs/sdk/getting-started.md), which has everything else.

| Command | What |
| --- | --- |
| `npm run preview` | The widgets with made-up data, at http://127.0.0.1:5181, following your edits |
| `npm run dev -- --settings settings.json` | The module in Haku's sandbox against your own Uptime Kuma. Git ignores `settings.json`: `{ "address": "192.168.1.20:3001", "username": "…", "password": "…" }` with a version 3 API key as the password |
| `npm run build` | Rebuilds `release/` and `haku-extension.json` |
| `npm test` | The module in Haku's sandbox against a made-up Uptime Kuma, as version 2 and version 3 |
| `npm run verify` | Checks the release matches the source, Haku accepts it and every widget fits. Needs Chrome or Chromium |

| Path | What |
| --- | --- |
| `haku.config.ts` | The extension: its version, widgets, settings and what the module may reach |
| `src/module.ts` | The module Haku runs in its sandbox: what to ask for and when to report |
| `src/kuma.ts` | Uptime Kuma's protocol, Socket.IO as text, for versions 2 and 3 |
| `src/reports.ts` | What Uptime Kuma knows, as the widgets' reports |
| `src/capabilities.ts` | The shape of those reports |
| `src/heartbeats.ts`, `src/headline.ts`, `src/service.ts`, `src/incidents.ts` | The widgets; `src/parts.ts` holds what they share and `src/samples.ts` their made-up data |
| `src/complications.ts` | The small readings for full pages |
| `release/`, `haku-extension.json` | What Haku installs. Generated: run `npm run build` |

Tested with Uptime Kuma 2.5.13 and 3.0.0-beta.4. Version 2 sends its whole list of services when something is edited, about 2.7 KB for each. With more than about 95 services that is over Haku's limit for one message, and needs a Haku with `skipLarge` ([HAK-630](https://linear.app/haku-displays/issue/HAK-630)).

## Release

Bump `version` in `haku.config.ts` (and a widget's own version if it changed), run `npm run build`, `npm test` and `npm run verify`, commit, then publish a GitHub Release whose tag is `v<version>`.

The icon is Uptime Kuma’s logo from [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons) (Apache License 2.0), resized. It belongs to its owner, who has no part in this extension.
