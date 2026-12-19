# RG Notify

VK mentions from Rodina Guard moderation chats, shown inside Arizona RP and Rodina RP.

- Shown as a card over the game or as a line in the game chat
- Personal mentions, replies and `@all` are set separately for staff and main chats
- Several notifications are grouped into a stack
- Any server can be muted
- Updates install automatically

## Installation

1. Install [MoonLoader 0.26](https://www.blast.hk/threads/13305/) into the game folder: `bin\arizona` or `bin\rodina`. Do not replace `bass.dll`.
2. Extract [`rg-notify.zip`](https://github.com/Codera-Development/rguard-notify/releases/latest/download/rg-notify.zip) into the same folder.
3. Turn off "Автоочистка" in the launcher settings, otherwise it deletes the script. A game file check deletes it too.
4. Enter `/rg` in the game and sign in through the forum.

Sign-in works for moderators in the [MVK panel](https://mvk.rodina-guard.com/game). If `/rg` is taken by another script, use `/rgn`.

## Security

The script sends nothing to the game server. Its access key can only read your own mentions, is encrypted on disk and can be revoked in the panel. Updates are verified by signature.

## License

[MIT](LICENSE) © 2026 [Codera Studio](https://codera-studio.dev)

The [Inter](app/assets/Inter-LICENSE.txt) font is licensed under the SIL OFL. The Rodina Guard emblem belongs to Rodina Guard.
