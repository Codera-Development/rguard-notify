# RG Notify

VK mentions from Rodina Guard moderation chats, shown inside Arizona RP.

Developed by [Codera Studio](https://codera-studio.dev).

![Mention list and in-game notifications](docs/panel.png)

## Features

| Feature | Description |
|---|---|
| Notifications | A card over the game or a line in the game chat, with the player's name highlighted |
| Mention types | Personal mentions, replies and `@all`, set separately for staff and main chats |
| Servers | Server crest on every message, and each server can be muted |
| Placement | The card can be dragged to any point on the screen |
| Updates | Installed automatically and verified by signature |

## Requirements

- Arizona Games Launcher for Windows
- [MoonLoader 0.26](https://www.blast.hk/threads/13305/)
- A forum account linked to a moderator in the MVK panel

SAMPFUNCS is supplied by the launcher. No other libraries are needed.

## Installation

1. Install MoonLoader into `bin\arizona` in the launcher folder. Keep the `bass.dll` supplied with the game.
2. Download `rg-notify.zip` from [Releases](https://github.com/Codera-Development/rguard-notify/releases/latest) or the [MVK panel](https://mvk.rodina-guard.com/game).
3. Extract it into `bin\arizona`.
4. Turn off "Автоочистка" in the launcher settings. It removes third-party files.

```
bin/arizona/
  moonloader/
    rg-notify.lua
    rg-notify/
      state.json
      1.1.0/
```

## Usage

Enter `/rg` in the game and sign in through the forum. Sign-in is required once. The same command opens the settings.

If another script already uses `/rg`, the command is `/rgn`.

<img src="docs/settings.png" width="420" alt="Settings">

## Security

- The script sends nothing to the game server.
- The access key only allows reading the user's own mentions. It is encrypted on disk and can be revoked in the panel.
- Updates without a valid signature are rejected. A version that fails to start is rolled back.

## Development

| Path | Contents |
|---|---|
| `rg-notify.lua` | Loader: selects the installed version and handles rollback |
| `app/` | Application code |
| `app/assets/` | Interface, font and sound |
| `scripts/` | Build and publishing |

The interface runs in the game's built-in Chromium. Mentions come from the API of the MVK panel.

To release a version, update `version` in `package.json` and run:

```
npm run release
```

The command requires the signing key at `~/.ssh/rg-notify-signing.pem` and a `.env` file with `RG_NOTIFY_HOST` and `RG_NOTIFY_DIR`.

## License

[MIT](LICENSE) © 2026 [Codera Studio](https://codera-studio.dev)

The Inter font is distributed under the [SIL Open Font License](app/assets/Inter-LICENSE.txt). The Rodina Guard emblem belongs to Rodina Guard.
