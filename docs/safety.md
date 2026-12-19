# Safety

Anyone can share a project on Scratch, so Flagship treats every game as something that shouldn't be able to touch your
computer. Here's what a game running in Flagship can and can't do.

## What a game can't do

- **Read or change your files.** Games run in a sandboxed window with no access to your files or the rest of your system.
- **Connect to the internet.** A game can't download anything, phone home or talk to a server. Its images and sounds come from the game file.
- **Run code from the internet.** TurboWarp's custom extensions that load from a web address are blocked.
- **See your other games' saves.** Each game's cloud-variable saves are kept separately.
- **Use your location, send notifications, read your clipboard or record your screen.** All refused.
- **Change Flagship itself.** The game page can only ask Flagship for the few things a player needs (its own file and settings).

A game is made of Scratch blocks. TurboWarp's compiler turns those blocks into fast JavaScript, but the blocks can still
only do what Scratch allows.

## What a game can do, and when

| Thing | When |
|---|---|
| **Use your microphone or webcam** | Only if you say yes. Flagship asks first ("*Game* wants to use your microphone"), and the answer lasts until you close the game. Say no and it won't ask again that session. A few Scratch games use these for the "loudness" block or video sensing. |
| **Lock your mouse** | When **Lock mouse** is on, for 3D games. <kbd>Esc</kbd> always gets it back. |
| **Open a web page** | Only in **your own browser**, never inside Flagship, and only normal `http(s)` links. |
| **Copy text to your clipboard** | Some games have a "copy save code" button. Reading the clipboard is refused. |
| **Save cloud variables** | On your computer, for that game only, if **Save cloud variables** is on. Never to Scratch's servers. |

**What this means for some projects:** games that need the internet, like Scratch's Text to Speech or Translate blocks,
or TurboWarp custom extensions loaded from a web address, won't work in Flagship. That's on purpose.

**Quitting always works:** <kbd>Ctrl</kbd> <kbd>W</kbd> is handled by Flagship, not the game, so a frozen or misbehaving game can't stop you closing it.

## Where games come from

- **The Store:** games I've picked and played in Flagship myself. That's a quality check, not a security audit.
- **Anything else:** games come straight from Scratch's servers. Scratch moderates what's shared there, but anyone can share a project.

Either way, the rules above apply to every game the same.

## Flagship itself

- **Built in public:** every release is built by GitHub Actions from the public source code, and every release has a
  `SHA256SUMS.txt` so you can check your download.
- **Updates** only come from Flagship's GitHub releases, and the updater checks each download's checksum before installing it.
- **Not code-signed:** I don't pay for Windows or Apple signing certificates, which is why your system warns you the first time.
- **Vibe-coded and not independently audited:** almost all of the code is written by AI (Claude). I test it and make the
  calls, but no security professional has reviewed it.

## Found a security problem?

Please report it privately instead of opening a public issue: on the repo, go to the
[**Security** tab → **Report a vulnerability**](https://github.com/Techrul/flagship/security/advisories/new).
