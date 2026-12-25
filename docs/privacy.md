# Privacy

**Short version:** no accounts, no tracking, no analytics, no ads, nothing sold or shared. Flagship talks to two
places, Scratch (for games) and GitHub (for the Store list and updates), and everything else stays on your computer.

## What Flagship connects to

| Where | When | What for |
|---|---|---|
| **Scratch** (`api.scratch.mit.edu`) | When you add a game, and when you open a game's details in the Store | The game's title, creator, instructions and notes. Store details are kept for a day so they open instantly. |
| **Scratch** (`projects.scratch.mit.edu`, `assets.scratch.mit.edu`) | When a game downloads | The game file, its images and its sounds |
| **Scratch** (`cdn2.scratch.mit.edu`) | When you add a game, and while browsing the Store | Thumbnails (from whatever image address Scratch gives) |
| **GitHub** (`api.github.com`, `raw.githubusercontent.com`) | When you open or refresh the Store, or open a game's ⋯ menu (to see if it's in the Store). Reused for 10 minutes. | The Store's game list, from the public [flagship-store](https://github.com/Techrul/flagship-store) repo |
| **GitHub** (`api.github.com`, `github.com` and GitHub's download servers) | When Flagship starts, every 6 hours while it's open, and when you click Update | Checking for a new version, and downloading it when you say so (or automatically, if you turned that on) |

That's the full list. It's checked against the code, and against what the app tried to reach during testing (that's how the Google spell-check request below was found and removed).

**What those servers see:** a normal web request: your IP address and the address being asked for. Flagship's own
GitHub requests name themselves `Flagship`. Flagship never sends your username, your library, your settings or any ID that
could tell it's you.

**What Flagship doesn't do:**
- No accounts or sign-ins.
- No analytics, telemetry or crash reports.
- No ads.
- Cloud saves stay on your computer: games that "save to the cloud" save into Flagship, never to Scratch's cloud servers.
- Games can't connect to the internet (see [Safety](safety.md)).
- No Google: Chromium's spell checker would download dictionaries from Google, so it's turned off.
- No TurboWarp servers: the downloader library can use TurboWarp's proxy, but only when it runs in a web browser.
  Flagship talks to Scratch directly.

Links you click, like **View on Scratch** or the GitHub links, open in **your own browser**, not inside Flagship.

## What Flagship keeps on your computer

All of it lives in one folder, and you can delete any of it:

- **Your games:** the game files and thumbnails you downloaded.
- **Your library list:** playtime, last played, favorites, your collections, your custom order, and per-game settings and usernames.
- **Your notes**, with each game, and **your screenshots**, only when you take one. Neither is ever uploaded. A game can't
  read them or take screenshots itself.
- **Your settings:** theme, profiles, your username (only ever given to games), update channel.
- **Cloud-variable saves**, separately for each game.
- **A copy of the Store list** and recently viewed Store details, for when you're offline.
- **Backups** of your library list and settings, made before going back from beta to stable.

The folder is `%APPDATA%\Flagship` (Windows), `~/Library/Application Support/Flagship` (Mac) or `~/.config/Flagship`
(Linux). See [Troubleshooting](troubleshooting.md#your-data) for what each part is.

## Other people's privacy policies

Flagship gets games from Scratch and its Store list and updates from GitHub, so their policies cover what their servers do:
[Scratch Privacy Policy](https://mitscratch.freshdesk.com/support/solutions/articles/4000219339) ·
[GitHub General Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## If this ever changes

Any feature that would connect somewhere new, or keep something new about you, gets listed here first. If Flagship ever
adds accounts or anything community-based, that comes with its own security review before it ships.
