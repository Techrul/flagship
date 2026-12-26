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
"===== a link that serves beta.94, then beta.95"
New-Item -ItemType Directory -Force served | Out-Null
foreach ($v in '94', '95') {
  Invoke-WebRequest "https://github.com/Techrul/flagship/releases/download/v0.7.2-beta.$v/SHA256SUMS.txt" -OutFile "sums$v.txt" -UseBasicParsing
  node scripts/render-packages.mjs --scoop-beta "0.7.2-beta.$v" "sums$v.txt" "served$v"
}
Copy-Item served94\flagship-beta.json served\
Start-Process node '-e "require(''http'').createServer((q,r)=>r.end(require(''fs'').readFileSync(''served/flagship-beta.json''))).listen(8123)"' -WindowStyle Hidden
Start-Sleep 2
scoop install http://127.0.0.1:8123/flagship-beta.json
State 'beta.94 installed'
Copy-Item served95\flagship-beta.json served\ -Force
"--- running: scoop update; scoop update flagship-beta"
scoop update; scoop update flagship-beta
State 'after updating'
"===== back to stable"
scoop uninstall flagship-beta; scoop bucket add flagship $bucket; scoop install flagship/flagship
State 'back on stable'
exit 0
