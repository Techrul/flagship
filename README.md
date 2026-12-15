# 🚩 Flagship

A game launcher for Scratch games. Paste a project link, and Flagship downloads it, keeps a local copy,
and plays it with [TurboWarp](https://turbowarp.org/)'s fast player. No browser tab needed.

> **Status:** early beta (v0.7). Expect things to break.

> [!WARNING]
> ## 🤖 This project is vibe-coded
> **Almost all of Flagship's code, tests, build setup and docs were written by an AI** ([Claude](https://claude.ai)).
> I (Techrul the human being) decide what to build, tests it, reports bugs and makes the calls, but **I do not write or review the code line by line.**
>
> - It works and has automated tests, but it hasn't had the careful human review a normal project gets. **There will be bugs.**
> - Don't use it for anything important. It's provided as-is under the [MIT license](LICENSE), with no warranty.
> - Found a problem? [Open an issue](https://github.com/Techrul/flagship/issues). Code from actual humans is very welcome.
>
> This is also why Flagship won't be on Flathub, which [lets reviewers reject AI-generated code](https://docs.flathub.org/docs/for-app-authors/requirements#generative-ai-policy).

## Features

- **Add games** by pasting a Scratch or TurboWarp link, or just the project ID
- **Games are saved locally**, so they keep working even if they get unshared
- **Store** of hand-picked games (every one tested in Flagship): one click adds a game with settings tuned for it (list kept in [flagship-store](https://github.com/Techrul/flagship-store))
  - Staff picks, a Recommended shelf, a **Works with touch** row, search by name, creator, ID or link, and a **Try something new** dice roll for a random game you don't have yet
- **Downloads** page: games download one at a time in a queue, with pause, resume, cancel, retry, speed and time left
- **Library** with thumbnails, playtime tracking, how much space each game takes, a **favorites** shelf, sorting (recently added/played, A–Z, most played, size, or drag them into your own order) and a card size slider
- **Cloud-variable saves** are kept on your computer, per game
- **Pause button** that freezes scripts, timers and sound, then resumes exactly where you left off
- **Setting profiles**: every TurboWarp option (FPS, interpolation, turbo, clone limits, stage size, controller support, mouse lock…) explained in plain English
  - **Enhanced** (default): smoother and faster than vanilla, and **almost** never breaks a game
  - **Vanilla**: exactly like Scratch
  - Make your own, pick any as the default, and tweak settings per game, even before it downloads (the sliders button next to Add game)
  - **Start in fullscreen**, for every game or just some
- **Your Scratch username** for games that greet you or keep saves per player, with a different one per game if you like
- **Adjustable interface size** (Settings → Appearance, or <kbd>Ctrl</kbd> <kbd>+</kbd> / <kbd>−</kbd>)
- **11 built-in themes** (true-black OLED (I hate cringe gray dark mode) by default), a custom accent color, [custom themes](#custom-themes), and an app icon that matches your theme
- **Updates itself**, with an optional [beta channel](#beta-channel)
- **Penny** 🚩, the mascot, waves hello, gives you a quick **welcome tour** on first launch (replay it in Settings) and keeps you company on empty pages and loading screens
- Runs on **Windows, macOS¹ and Linux**, on both x64 and ARM²

<sub>¹ I don't own a Mac so I have not personally tested on Mac.<br>
² I don't own an ARM PC either so I haven't personally tested it on ARM.</sub>

## Install

Grab the file for your system from the [latest release](https://github.com/Techrul/flagship/releases/latest),
or use a package manager (no "unknown app" warnings, since it downloads and checks the file instead of your browser).

> [!TIP]
> **Which file?** `x64` / `x86_64` / `amd64` are all the same thing: **almost every PC**.
> Only pick `arm64` / `aarch64` for ARM devices like a Raspberry Pi or a Snapdragon laptop.

Every release has a `SHA256SUMS.txt` if you want to check your download integrity.
Package managers (Scoop, Homebrew, winget, AUR) go live with the first stable v0.5 release.

### Windows

| Way | How |
|---|---|
| **Installer** | Download `…-win-x64.exe` and run it. Updates itself. |
| **Portable** | Download `…-win-x64.zip`, unzip anywhere, run `Flagship.exe`. |
| **Scoop** | `scoop bucket add flagship https://github.com/Techrul/flagship` then `scoop install flagship/flagship` |
| **winget** | Submitted and waiting for Microsoft's approval. Once it's in: `winget install Techrul.Flagship` |

**"Windows protected your PC"?** Flagship isn't signed with a paid certificate cause I don't got money like that. Click **More info → Run anyway**.

### Linux

| Distro | Download | How |
|---|---|---|
| **Any** (incl. Steam Deck) | `…-linux-x86_64.AppImage` | Make it executable, then double-click. **Recommended:** updates itself without a password. |
| **Debian / Ubuntu / Mint** | `…-linux-amd64.deb` | `sudo apt install ./Flagship-*.deb` |
| **Fedora / openSUSE** | `…-linux-x86_64.rpm` | `sudo dnf install ./Flagship-*.rpm` |
| **Arch / CachyOS / Manjaro** | `…-linux-x64.pacman` | See [Arch](#arch) below |
| **Anything else** | `…-linux-x64.tar.gz` | Unpack anywhere and run `flagship` |

**AppImage doesn't open?**
1. Make it executable: right-click → **Properties → Permissions → Is executable**, or `chmod +x Flagship-*.AppImage`.
2. On Arch-based distros, install FUSE 2: `sudo pacman -S fuse2`.
3. "Could not be run by the operating system" means you probably grabbed the wrong architecture. Get the `x86_64` one (or `arm64` on ARM).
4. Still nothing? Run it from a terminal and [open an issue](https://github.com/Techrul/flagship/issues) with what it prints.

#### Arch

Works on Arch and anything based on it (CachyOS, EndeavourOS, Manjaro, Garuda…). The quickest way downloads the
newest `.pacman` and installs it (works in bash, zsh and fish):

```sh
curl -LO "$(curl -s https://api.github.com/repos/Techrul/flagship/releases/latest | grep -o 'https://[^"]*linux-x64\.pacman')"
sudo pacman -U ./Flagship-*-linux-x64.pacman
```

On ARM, change both `linux-x64` to `linux-aarch64`. Flagship updates itself after this (it asks for your password to install).
Or use the AppImage, which updates without a password.

The AUR package (`flagship-bin`) is ready and goes up once [AUR registration](https://archlinux.org/news/) reopens.

<details>
<summary>Build the package yourself with <code>makepkg</code></summary>

Uses the same PKGBUILD that will go to the AUR, so you can read it first:

```sh
git clone https://github.com/Techrul/flagship
cd flagship/packaging/aur
less PKGBUILD        # optional: have a look
makepkg -si
```

To update: `git pull`, then `makepkg -si` again in `packaging/aur`. To remove: `sudo pacman -R flagship-bin`.

</details>

### macOS

> [!CAUTION]
> **The Mac version is untested.** Nobody has installed or played Flagship on a Mac yet (You could be the first!).
> It's built on GitHub's Mac machines and the automated tests pass there, but that's all.
> If you try it, please [open an issue](https://github.com/Techrul/flagship/issues) saying whether it worked, even if it did.

| Way | How |
|---|---|
| **Download** | `…-mac-universal.dmg` (Intel and Apple Silicon) |
| **Homebrew** | `brew tap techrul/flagship https://github.com/Techrul/flagship` then `brew install --cask techrul/flagship/flagship` |

**macOS won't open it?** Open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**.
The Homebrew tap is this repo, not Homebrew's official list, so you're trusting this repo when you use it.

## Updates

Flagship checks for updates when it starts (and every few hours while open) and shows a banner when one is out.
**Nothing downloads until you click Update**, unless you turn on **Download updates automatically** in
Settings → Updates & about (handy for big picture).

| How you installed it | Updating |
|---|---|
| **AppImage**, **Windows installer** | Click **Update**. It installs when you close Flagship, or click **Restart now**. |
| **.deb / .rpm / .pacman** | Click **Update**, then **Install** (asks for your password). |
| **winget / Scoop / Homebrew** | `winget upgrade`, `scoop update flagship` or `brew upgrade` |
| **macOS .dmg, .zip, .tar.gz, makepkg** | The banner links to the download. (Mac self-updating needs a paid Apple certificate.) |
| **git clone** | Click **Update now**: it pulls, rebuilds and restarts. |

> [!NOTE]
> Self-updating starts with **v0.5.0**. On v0.4.x, download v0.5.0 by hand once.

### Beta channel

Want changes before they're released? **Settings → Updates & about → Update channel → Beta.**

- Every push to the `beta` branch is built automatically (~15 minutes) and published as a pre-release like `v0.6.1-beta.42`. Betas can be buggy.
- Switching back to **Stable** keeps your beta until the next stable release is out.
- Beta broken? **Back to stable now** goes straight back to the last stable release. Your library and settings are backed up first (to `backups/` in Flagship's data folder).
- Running from a git clone? Stable = the `main` branch, Beta = `beta`. Switching changes branch and restarts.

## Playing games

| Do this | How |
|---|---|
| Fullscreen on/off | <kbd>F11</kbd> or the **Fullscreen** button. <kbd>Esc</kbd> also leaves it. |
| Get the buttons back in fullscreen | Push the mouse against the very top edge of the screen |
| Turbo mode on/off | <kbd>Shift</kbd> + click the green flag. A **⚡ Turbo** button shows while it's on; click it to turn turbo off. |
| Pause | The pause button. Scripts, timers and sound freeze until you resume. |
| Quit the game | <kbd>Ctrl</kbd> <kbd>W</kbd> or **Quit**. Works even while it's loading or frozen. |
| Instructions & credits | ⋯ on the game → **About & controls** |

> **KDE Plasma on Wayland:** going fullscreen while a big game is still loading can leave the window at the wrong size
> (a desktop/Electron issue). On Wayland, Flagship waits until the game has loaded, then goes fullscreen.
> Press <kbd>F11</kbd> again to cancel. **Start in fullscreen** isn't affected.

## Uninstalling

**Settings → Updates & about → Uninstall Flagship…** removes it the right way for how you installed it.
It deletes the AppImage, runs the Windows uninstaller, or removes the .deb/.rpm/.pacman package (asks for your password).
For winget, Scoop, Homebrew and portable copies, it shows you the command or folder to remove.
From a terminal instead: `sudo pacman -R flagship`, `sudo apt remove flagship` or `sudo dnf remove flagship`.

Your library, notes and settings are kept unless you tick the box. They live in:
`%APPDATA%\Flagship` (Windows), `~/Library/Application Support/Flagship` (Mac), `~/.config/Flagship` (Linux).

## Custom themes

**Settings → Appearance → Open folder.** Copy `example.css`, rename it, change the colors, then hit **Reload**.
The first line (`/* name: My Theme */`) sets the name shown in Flagship. Any color you don't set falls back to the OLED theme.

## Roadmap (Subject to change based on vibes)

| Version | Focus |
|---|---|
| v0.1 – v0.3 | ✅ Library, downloader, player, settings, profiles, themes, pause button |
| v0.4 | ✅ Builds for every platform, GitHub releases, package managers |
| v0.5 | ✅ Self-updating, beta channel, uninstall button, favorites, sorting |
| v0.6 | ✅ **Store** of hand-picked games, staff picks, Try something new |
| v0.7 | ✅ Penny the mascot, welcome tour, Downloads page, storage per game, per-game usernames, start in fullscreen, smoother fullscreen and loading |
| Next | Per-game notes & save-code vault, collections |
| Then | Search Scratch, studio import, on-screen touch controls |
| Then | Big picture mode, controller navigation, controller presets |
| Later | Save states, plugins |

## Running from source

Needs [Node.js](https://nodejs.org/) 22+ and git.

```sh
git clone https://github.com/Techrul/flagship
cd flagship
npm install
npm start
```

- **Settings → Updates & about → Add to app menu** (Linux and Windows) lets you open your clone like a normal app.
- The clone updates itself from the branch it's on (or `git pull` then `npm start`).
- `npm test` runs the tests, `npm run build` makes a production build, `npm run dist` builds installers into `release/`.

## Maintainer notes

<details>
<summary>The Store</summary>

The Store's game list lives in its own repo, **[Techrul/flagship-store](https://github.com/Techrul/flagship-store)**,
so changing it never needs a Flagship release. Flagship only downloads its `store.json`.

**Adding a game from Flagship:** turn on **Settings → Updates & about → Store curator tools**, tune the game until it
plays well, then **⋯ → Add to Store…**: tick Recommended if you like, add tags and a note, and click **Copy & open the form**.
Paste the line into the first box of the form that opens and click **Run workflow**. The game's settings become its Store preset.

You can also use the forms directly in that repo: **Actions → Add to Store** (project ID, tags, note, profile, FPS,
interpolation, controller) or **Actions → Remove from Store**. Only the repo owner can run them, so nobody else can
change the Store.

</details>

<details>
<summary>Releasing</summary>

Work lands on `beta`. Tested work gets merged into `main`. Every push to either builds and tests all platforms (Actions tab).

**Beta builds are automatic.** Every push to `beta` publishes a pre-release `v<next version>-beta.<run number>`.
The next version is `package.json`'s, or one patch higher if that's already out as stable. Only the newest 3 are kept,
and older ones (with their tags) are deleted, including any `-beta.N` pre-release made by hand.

**Stable release:**
1. Set `version` in `package.json` on `beta`, then merge `beta` into `main`.
2. **Releases → Draft a new release.** Tag = `v` + that exact version (e.g. `v0.6.0`), target = `main`, **Pre-release unticked**.
3. Publish. CI builds every platform (~15 min) and attaches the files, `SHA256SUMS.txt`, and the `latest*.yml` / `.blockmap`
   files that self-updating copies need (don't delete those).

If the tag and `package.json` don't match, the build stops with an error: delete the release *and* its tag, fix it, and publish again.

</details>

<details>
<summary>Package managers</summary>

On a stable release, CI updates these:

| Package manager | How | Setup needed |
|---|---|---|
| Scoop | Commits `bucket/flagship.json` to `main` | none |
| Homebrew | Commits `Casks/flagship.rb` to `main` | none |
| winget | Opens a PR to `microsoft/winget-pkgs` | `WINGET_TOKEN` repo secret (classic token, `public_repo` scope) |
| AUR | Pushes `packaging/aur/PKGBUILD` to `flagship-bin` | ⏸️ AUR registration is paused. When it reopens: make an [AUR account](https://aur.archlinux.org/register), add an SSH key, then add `AUR_SSH_PRIVATE_KEY` and `AUR_EMAIL` repo secrets |

Without the secrets, those steps are skipped with a note in the run log.

All package files are generated by `scripts/render-packages.mjs` from the release's checksums. Edit that, not the generated files.

First AUR upload by hand (after a stable release, so `packaging/aur/PKGBUILD` exists on `main`):

```sh
git clone ssh://aur@aur.archlinux.org/flagship-bin.git
cp flagship/packaging/aur/PKGBUILD flagship-bin/
cd flagship-bin
makepkg -si                          # build + install it as a test
makepkg --printsrcinfo > .SRCINFO
git add PKGBUILD .SRCINFO && git commit -m "Initial upload" && git push
```

</details>

## Credits & legal

- Games run on the [TurboWarp](https://github.com/TurboWarp) player (Scaffolding, from [`@turbowarp/packager`](https://github.com/TurboWarp/packager)) and are downloaded with [`@turbowarp/sbdl`](https://github.com/forkphorus/sb-downloader).
- Scratch projects belong to their creators and are shared under Scratch's Creative Commons license. Flagship always shows the original author.
- Flagship is not affiliated with, endorsed by, or connected to the Scratch Team or Scratch Foundation. Scratch is a trademark of the Scratch Foundation.
- Code written by Claude (Anthropic), directed and tested by Techrul. See the notice at the top.

Flagship itself is MIT licensed. See [LICENSE](LICENSE).
