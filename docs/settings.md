# Settings explained

Flagship runs games on [TurboWarp](https://turbowarp.org)'s player, which has a lot of knobs Scratch doesn't. This page
explains each one, when to change it, and how profiles and per-game tweaks fit together.

## Profiles

A **profile** is a set of player settings. Every game follows one, and you can tweak single settings for one game on top.

| Profile | What it is |
|---|---|
| **Enhanced** (default) | Recommended. Smoother motion, sharper pen, Scratch's limits removed, and a pause button. Works with almost every game. |
| **Vanilla** | Exactly like playing on Scratch. Use it if a game acts weird with Enhanced. |
| **Your own** | Settings → **Setting profiles** → **+ New profile**. Make as many as you like and pick any as the default. |

Enhanced is Vanilla plus: **Interpolation**, **High quality pen**, **Warp timer**, **Infinite clones**, **Remove fencing**,
**Remove misc limits** and the **Pause button**. Everything else is the same.

**Where to change things**

- **Every game:** Settings → Setting profiles (edit a profile, or choose which one is the default).
- **One game:** ⋯ on the game → **Game settings**. Pick a different profile for it, or change single settings just for that game.
  The game's card shows how many settings you've changed, and **Clear this game's changes** puts it back.
- **Before a game downloads:** the sliders button next to **Add game**.
- **Store games** come with settings I tuned for them, saved as that game's changes, so you can still adjust them.

**Live or next launch?** Framerate, Interpolation, Turbo mode, High quality pen, Infinite clones, Remove fencing,
Remove misc limits and the Pause button change instantly, even mid-game. The rest apply the next time you open the game.

## Speed & smoothness

| Setting | Vanilla | Enhanced | What it does |
|---|---|---|---|
| **Framerate** | 30 FPS | 30 FPS | Scratch games run at 30 FPS. 60, 120 or 240 look smoother, but most games are built around 30, so they'll also run faster. If you just want it smoother, use Interpolation. |
| **Interpolation** | off | **on** | Draws in-between frames so movement looks like 60+ FPS without speeding the game up. It can look a bit floaty in a few games. |
| **Turbo mode** | off | off | Runs scripts as fast as possible instead of once per frame. Great for slow loading screens and heavy simulations, way too fast for most normal games. Toggle it mid-game with <kbd>Shift</kbd> + click on the green flag. |
| **High quality pen** | off | **on** | Draws pen lines at your screen's resolution instead of Scratch's 480×360. Drawing and 3D-style games get much sharper; it can be slower on weak PCs. |

## Compatibility

Only change these if a game glitches, or its instructions tell you to.

| Setting | Vanilla | Enhanced | What it does |
|---|---|---|---|
| **Compiler** | on | on | TurboWarp's big speed boost: it turns Scratch blocks into JavaScript, often 10× faster or more. Turn it off only if a game behaves differently than on Scratch. |
| **Warp timer** | off | **on** | Stops "run without screen refresh" loops from freezing the whole game if they get stuck. Slightly slower. Turn it on if a game freezes. |
| **Infinite clones** | off | **on** | Removes Scratch's 300-clone limit. A few games rely on that limit (for example to cap bullets), so if things spawn out of control, turn this off. |
| **Remove fencing** | off | **on** | Lets sprites go fully off-screen. Normally Scratch keeps a bit of every sprite visible at the edges. |
| **Remove misc limits** | off | **on** | Removes small Scratch limits, like how far sound effects and pitch can go. |
| **Stage width / height** | 480 × 360 | 480 × 360 | Only for projects made for a custom stage size (TurboWarp projects sometimes are). Normal Scratch games are 480 × 360. |

## Saves

| Setting | Vanilla | Enhanced | What it does |
|---|---|---|---|
| **Save cloud variables** | on | on | Games that save progress in cloud variables (☁) remember it on this computer, separately for each game. Off means they start fresh every time. Nothing is sent to Scratch's servers. |

Lots of Scratch games use **save codes** instead (a long string you copy and paste back in later). Flagship doesn't
handle those for you yet: a notes and save-code vault is next on the roadmap.

## Controls & launching

| Setting | Vanilla | Enhanced | What it does |
|---|---|---|---|
| **Controller support** | off | off | Play with a gamepad: sticks and buttons are mapped to keys automatically, and a controller button shows up in the player so you can remap them. |
| **Lock mouse** | off | off | Locks the mouse inside the game, for 3D and first-person games. <kbd>Esc</kbd> gets your mouse back. |
| **Pause button** | off | **on** | Adds a pause button next to the green flag. Pausing freezes scripts, timers and sound, and picks up exactly where you left off. Scratch itself has no pause. |
| **Skip "Click to play"** | off | off | Starts games immediately. Sound may stay muted until you click the game once (browsers won't play sound before you interact). |
| **Start in fullscreen** | off | off | Opens the game fullscreen. <kbd>F11</kbd> or <kbd>Esc</kbd> leaves it; push the mouse against the top of the screen for the buttons. |

## Not player settings, but related

- **Username:** what the Scratch "username" block returns, for games that greet you or keep saves per player.
  Set it in Settings → **Player** → Username (or in the welcome tour). Each game can have its own: ⋯ → **Game settings** → Username. Blank means it uses the one from Settings.
- **Microphone and webcam:** a few Scratch games react to sound or use the webcam. Flagship asks before a game can use
  them, and your answer lasts until you close the game. See [Safety](safety.md).

## Quick fixes

| The game… | Try |
|---|---|
| runs way too fast | Framerate back to 30, Turbo mode off |
| looks choppy | Interpolation on (not Framerate) |
| freezes | Warp timer on |
| spawns things out of control | Infinite clones off |
| acts differently than on Scratch | Switch it to the **Vanilla** profile; if that fixes it, turn Enhanced's settings back on one by one to find the culprit |
| still acts differently | Compiler off |
| has blurry pen drawings | High quality pen on |
