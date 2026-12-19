# Custom themes

Every color in Flagship comes from a handful of CSS variables, so a theme is just a small `.css` file that sets them.
Themes apply everywhere: the library, the Store, Settings and the game window around the stage (never the game itself).

## Quick start

1. **Settings → Appearance → Custom themes → Open folder.**
2. Copy `example.css` and rename the copy (e.g. `sunset.css`).
3. Change the first line to your theme's name, then change the colors.
4. Back in Flagship, click **Reload**. Your theme shows up in the **Theme** list.

After that, save the file and click **Reload** whenever you change it.

The themes folder is inside Flagship's data folder:

| System | Folder |
|---|---|
| Windows | `%APPDATA%\Flagship\themes` |
| macOS | `~/Library/Application Support/Flagship/themes` |
| Linux | `~/.config/Flagship/themes` |

File names can use letters, numbers, spaces, dots, dashes and underscores (up to 80 characters) and must end in `.css`.

## The example theme

This is the `example.css` Flagship creates in an empty themes folder (minus its how-to comment):

```css
/* name: Example: Ember (edit me!) */
:root {
  --bg: #1a0f0a;            /* window background */
  --surface: #2a1810;       /* cards, inputs, menus */
  --surface-hover: #3a2216; /* hovered cards and buttons */
  --border: #4a2c1c;        /* outlines */
  --text: #fff1e6;          /* main text */
  --text-dim: #c49a7f;      /* secondary text */
  --accent: #ff8a3d;        /* buttons, highlights */
  --accent-text: #1a0a00;   /* text on top of the accent color */
  --danger: #ff5c7a;        /* remove buttons, errors */
  --radius: 14px;           /* corner roundness */
}
```

**The name line:** a comment like `/* name: My Theme */` near the top sets the name shown in Flagship. Without it, the
file name is used.

## Every variable

Anything you don't set falls back to the **OLED** theme's value (the defaults below), so a theme can be as short as one line.

| Variable | OLED default | What it colors |
|---|---|---|
| `--bg` | `#000000` | The window background |
| `--surface` | `#0b0b0b` | Cards, inputs, menus, dialogs |
| `--surface-hover` | `#151515` | Cards and buttons under the mouse |
| `--border` | `#1f1f1f` | Outlines and dividers |
| `--text` | `#f2f2f2` | Main text |
| `--text-dim` | `#8a8a8a` | Secondary text: authors, descriptions, hints |
| `--accent` | `#2ee6c8` | Buttons, the active tab, focus rings, progress bars, links, and Penny the mascot |
| `--accent-text` | `#001a16` | Text and icons drawn on top of the accent color |
| `--danger` | `#ff5c7a` | Remove buttons, errors, Penny's cheeks |
| `--overlay` | `rgba(0, 0, 0, 0.72)` | The dimmed backdrop behind dialogs and the welcome tour |
| `--radius` | `12px` | Corner roundness of cards and dialogs |
| `--radius-control` | `7px` | Corner roundness of every button, input, tab, chip and badge |
| `--shadow-lift` | `0 10px 28px rgba(0, 0, 0, 0.38)` | The shadow under things that pop up or lift on hover |
| `--font` | `system-ui, …` | The font for everything |

Values can be any CSS color (`#hex`, `rgb()`, `hsl()`, color names…).

## Good to know

- **Light themes:** add `color-scheme: light;` inside `:root`. That makes built-in bits like scrollbars, text boxes and dropdowns light too.
- **Custom accent color** (Settings → Appearance) wins over your theme's `--accent`. Turn it off to see your theme's own.
- **The app icon** follows `--accent` when **Match app icon to theme** is on.
- **Readable buttons:** pick an `--accent-text` that contrasts with `--accent` (dark text on a bright accent, or the other way around).
- **Fonts:** use a font installed on your computer, e.g. `--font: "Comic Neue", sans-serif;`. Fonts and images from the
  internet are blocked on purpose (Flagship's pages can't load anything from the internet).
- **Images:** you can use a `data:` image, since those live inside your file. For a window-wide background, put it on `body`:
  ```css
  body { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Ccircle cx='1' cy='1' r='1' fill='%23888'/%3E%3C/svg%3E"); }
  ```
- **A missing theme file** makes Flagship fall back to OLED and say so in Settings.

## Styling specific parts

A theme is a full CSS file, so you can also style individual parts of the app, not just the variables:

```css
/* name: Chunky */
:root { --radius: 18px; --radius-control: 12px; }

/* Thicker outline on game cards when you hover them */
.card:hover { border-width: 2px; }

/* A tinted top bar */
.topbar { background: color-mix(in srgb, var(--accent) 8%, var(--bg)); }

/* Square tabs, and an outline on the active one */
.tab { border-radius: 0; }
.tab.active { outline: 2px solid var(--text); }
```

> [!WARNING]
> The variables above are the stable part: they'll keep working across updates. Class names like `.card`, `.topbar`
> or `.tab` are Flagship's internals and **can change in any update**, which might break that part of your theme.
> To find a class name, run Flagship from source (`npm start`) and inspect it with the developer tools, or look in
> `src/renderer/library/library.css` and `src/renderer/player/player.css`.

## Sharing themes

A theme is one small file, so share it however you like. Others drop it into their themes folder and click **Reload**.
Only use themes from people you trust: a theme can't run code or reach the internet, but it can make the app hard to read.
