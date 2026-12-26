$ProgressPreference = 'SilentlyContinue'
iex "& {$(irm get.scoop.sh)} -RunAsAdmin" | Out-Null
$env:PATH = "$env:USERPROFILE\scoop\shims;$env:PATH"
"===== beta"
scoop install https://raw.githubusercontent.com/Techrul/flagship/scoop-beta/flagship-beta.json
"===== stable, as the next release will have it"
Invoke-WebRequest "https://github.com/Techrul/flagship/releases/download/v0.7.1/SHA256SUMS.txt" -OutFile sums.txt -UseBasicParsing
node scripts/render-packages.mjs 0.7.1 sums.txt out | Out-Null
scoop uninstall flagship-beta
scoop install .\out\bucket\flagship.json
Start-Process "$env:USERPROFILE\scoop\apps\flagship\current\Flagship.exe"; Start-Sleep 5
"started: $([bool](Get-Process Flagship -ErrorAction SilentlyContinue))"
exit 0
