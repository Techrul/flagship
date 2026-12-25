# Troubleshooting & FAQ

## Installing

**Windows says "Windows protected your PC".** Flagship isn't signed with a paid certificate. Click **More info → Run anyway**.
Installing with [Scoop](../README.md#windows) avoids the warning, since Scoop downloads and checks the file instead of your browser.

**macOS won't open it.** Open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**.
The Mac version is untested so far. If you try it, please [open an issue](https://github.com/Techrul/flagship/issues)
saying whether it worked, even if it did.

**The AppImage doesn't open (Linux).**
1. Make it executable: right-click → **Properties → Permissions → Is executable**, or `chmod +x Flagship-*.AppImage`.
2. On Arch-based distros, install FUSE 2: `sudo pacman -S fuse2`.
3. "Could not be run by the operating system" usually means the wrong architecture: get `x86_64` (or `arm64` on ARM).
4. Still nothing? Run it from a terminal and open an issue with what it prints.

**Which file do I download?** `x64`, `x86_64` and `amd64` are all the same thing: almost every PC. Only pick `arm64` /
`aarch64` for ARM devices like a Raspberry Pi or a Snapdragon laptop.

## Adding games

**"Project … wasn't found."** Flagship can only download projects that are **shared** on Scratch. Check the link opens
on scratch.mit.edu while signed out. You can paste a full link (`scratch.mit.edu/projects/…` or `turbowarp.org/…`)
or just the number.

**A download is stuck.** Open the **Downloads** tab: you can pause, resume, cancel or retry it there. Games download one
at a time, so others wait their turn.

**"Couldn't reach Scratch."** Check your internet connection, or try again in a bit if Scratch itself is down.

**The Store says "Offline: showing the last saved Store".** It couldn't reach GitHub, where the Store list lives, so it
shows the copy it saved last time. Click refresh to try again.

## Playing

**A game won't load.** It says why in small print under the message. Try ⋯ on the game → **Re-download** (keeps your
playtime, notes and settings). If it still fails, open an issue with that small print and the game's link.

**A game acts differently than on Scratch.** Switch it to the **Vanilla** profile (⋯ → Game settings). See the
[quick fixes](settings.md#quick-fixes) for runs-too-fast, freezes and more.

**There's no sound.** Click the game once. Browsers don't play sound before you interact, which matters if
**Skip "Click to play"** is on.

**My progress is gone.** Games that save with cloud variables (☁) keep progress only if **Save cloud variables** is on
(it is by default). Games that use **save codes** expect you to copy the code somewhere yourself.

**A game asked for my microphone or webcam.** Some Scratch games react to sound or use the webcam. Allow it only if
you want that game to use it; the answer lasts until you close the game. See [Safety](safety.md).

**Fullscreen went weird.** On Linux with Wayland (e.g. KDE Plasma), Flagship waits for big games to load before going
fullscreen. If something still looks off, press <kbd>F11</kbd> twice.

## Your data

Everything Flagship keeps is in one folder:

| System | Folder |
|---|---|
| Windows | `%APPDATA%\Flagship` |
| macOS | `~/Library/Application Support/Flagship` |
| Linux | `~/.config/Flagship` |

| Inside | What it is |
|---|---|
| `library/` | Your games: one folder each (the game file, its thumbnail and your notes for it in `notes.json`), plus `library.json` with playtime, favorites and per-game settings, and `collections.json` with your collections |
| `screenshots/` | Your screenshots, one folder per game (named by its Scratch project ID) |
| `settings.json` | Your settings and profiles |
| `themes/` | Your custom themes |
| `backups/` | Automatic backups of your library list and settings, made before going back from beta to stable |
| `store-cache/` | The last copy of the Store, for when you're offline |
| `Local Storage/` | Cloud-variable saves (it's Chromium's folder; leave its contents alone) |
| The rest | Caches Flagship can rebuild |

**Back up or move your library:** quit Flagship, then copy the whole folder to the same place on the other computer.
Copy all of it, since cloud saves live in `Local Storage/`.

**Reset your settings:** quit Flagship and delete `settings.json`. Your games stay.

**Start completely fresh:** quit Flagship and delete the whole folder.

## Updates & versions

**Updates:** Flagship checks when it starts (and every few hours while open) and shows a banner. Nothing downloads until
you click **Update**, unless you turn on **Download updates automatically**.

**Betas:** Settings → Updates & about → **Update channel → Beta** gets changes before they're released. They can be
buggy. **Back to stable now** goes straight back to the last stable release, after backing up your library list and
settings to `backups/`.

## Uninstalling

**Settings → Updates & about → Uninstall Flagship…** removes it the right way for how you installed it. Your data
folder is kept unless you tick the box.

## Still stuck?

[Open an issue](https://github.com/Techrul/flagship/issues) with what you did, what happened, your system, and your
Flagship version (Settings → Updates & about).
