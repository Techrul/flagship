# Scoop (Windows)

[Scoop](https://scoop.sh) installs apps from PowerShell. With it, Windows doesn't show the blue "Windows protected your
PC" screen, since Scoop downloads and checks Flagship instead of your browser.

**Close Flagship before running any of these.** Your games, notes, screenshots and settings stay when you update or switch.

| To do this | Run this in PowerShell |
|---|---|
| Install | `scoop bucket add flagship https://github.com/Techrul/flagship; scoop install flagship/flagship` |
| Update | `scoop update; scoop update flagship` |
| Uninstall | `scoop uninstall flagship` |

Scoop does the updating, so Flagship can't do it with one click like the `.exe` install can. When there's a new version,
Flagship tells you, and **Copy command** gives you the right line to paste.

## Beta

Betas are newer but can be buggy. With Scoop they're a separate package, `flagship-beta`:

| To do this | Run this in PowerShell |
|---|---|
| Switch to beta | `scoop uninstall flagship; scoop install https://raw.githubusercontent.com/Techrul/flagship/scoop-beta/flagship-beta.json` |
| Update the beta | `scoop update; scoop update flagship-beta` |
| Go back to stable | `scoop uninstall flagship-beta; scoop bucket add flagship https://github.com/Techrul/flagship; scoop install flagship/flagship` |

You can also pick the channel in Settings → Updates & about → **Update channel**, and Flagship shows the command to switch.

Only keep one of the two installed: they share the same games and settings. The beta package also gets stable releases
when those are newer.

## Good to know

- **"The 'flagship' bucket already exists"** is fine, it just means that step was already done.
- **Scoop says Flagship is still running?** Close it, including any open games, and run the command again.
- **Your data isn't deleted when you uninstall.** It's in `%APPDATA%\Flagship`; see [Your data](troubleshooting.md#your-data).
