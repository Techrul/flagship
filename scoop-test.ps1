$ProgressPreference = 'SilentlyContinue'
iex "& {$(irm get.scoop.sh)} -RunAsAdmin" | Out-Null
$env:PATH = "$env:USERPROFILE\scoop\shims;$env:PATH"
function State($label) {
  "----- $label"
  scoop list 6>$null | ? { $_.Name -match 'flagship' } | % { "  installed: $($_.Name) $($_.Version) from $($_.Source)" }
  foreach ($p in 'flagship', 'flagship-beta') {
    $exe = "$env:USERPROFILE\scoop\apps\$p\current\Flagship.exe"
    if (Test-Path $exe) { "  $p exe there | downloaded-from-internet tag: $([bool](Get-Item $exe -Stream Zone.Identifier -ErrorAction SilentlyContinue))" }
  }
  "  data kept: $(Test-Path "$env:APPDATA\Flagship\library\keepsake.txt")"
}
function Ask($p) {
  Start-Process "$env:USERPROFILE\scoop\apps\$p\current\Flagship.exe" '--remote-debugging-port=9333'
  Start-Sleep 12; node scoop-ask.mjs
  Get-Process Flagship -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 3
}
New-Item -ItemType Directory -Force "$env:APPDATA\Flagship\library" | Out-Null; 'mine' | Set-Content "$env:APPDATA\Flagship\library\keepsake.txt"
$cmd = [regex]::Matches((Get-Content src/shared/scoop.ts -Raw), "'(https://[^']+)'") | % { $_.Groups[1].Value }
$bucket = $cmd[0]; $beta = $cmd[1]
scoop bucket add flagship $bucket; scoop install flagship/flagship
State 'stable installed'
"===== switch to beta"
scoop uninstall flagship; scoop install $beta
State 'after switching to beta'; Ask 'flagship-beta'
"===== pretend an older beta is installed, then update"
Get-ChildItem "$env:USERPROFILE\scoop\apps\flagship-beta\current" -Filter *.json | % { "  $($_.Name)" }
$m = (Get-ChildItem "$env:USERPROFILE\scoop\apps\flagship-beta\current" -Filter *manifest.json | select -First 1).FullName
(Get-Content $m -Raw) -replace '("version":\s*")[^"]+', '${1}0.7.2-beta.1' | Set-Content $m
scoop update; scoop update flagship-beta
State 'after updating beta'
"===== back to stable"
scoop uninstall flagship-beta; scoop bucket add flagship $bucket; scoop install flagship/flagship
State 'back on stable'
exit 0
