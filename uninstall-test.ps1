$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$dir = "$env:LOCALAPPDATA\Programs"; $data = "$env:APPDATA\Flagship"
function Top { [Windows.Automation.AutomationElement]::RootElement.FindAll('Children', [Windows.Automation.Condition]::TrueCondition) | % { "$($_.Current.ClassName): $($_.Current.Name)" } }
function Wizard { [Windows.Automation.AutomationElement]::RootElement.FindAll('Children', [Windows.Automation.Condition]::TrueCondition) | ? { $_.Current.ClassName -eq '#32770' -and $_.Current.Name -match 'Flagship' } | select -First 1 }
function Buttons($w) { $w.FindAll('Descendants', (New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Button))) }
function Click($w, $re) { $b = Buttons $w | ? { $_.Current.Name -match $re -and $_.Current.IsEnabled } | select -First 1; if ($b) { "  click '$($b.Current.Name)'"; $b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() } }
function Case($label, $exe, $mode, $action) {
  "===== $label / $mode / $action"
  Start-Process $exe '/S' -Wait
  $app = Get-ChildItem $dir -Recurse -Filter Flagship.exe | select -First 1
  New-Item -ItemType Directory -Force "$data\library" | Out-Null; 'mine' | Set-Content "$data\library\keepsake.txt"
  $before = Top
  $env:FLAGSHIP_UNINSTALL_NOW = $mode
  Start-Process $app.FullName; $env:FLAGSHIP_UNINSTALL_NOW = ''
  $seen = @{}; $console = @{}
  $until = (Get-Date).AddSeconds(14)
  while ((Get-Date) -lt $until) {
    Top | ? { $before -notcontains $_ } | % { $seen[$_] = 1 }
    Get-CimInstance Win32_Process -Filter "Name='cmd.exe' or Name='timeout.exe'" | ? { $_.CommandLine -match 'Uninstall Flagship|timeout ' } | % { $console["$($_.Name): $($_.CommandLine)"] = 1 }
    Start-Sleep -Milliseconds 150
  }
  "windows seen:"; $seen.Keys | % { "  $_" }
  "command programs seen:"; $console.Keys | % { "  $_" }
  "BEFORE confirming, data still there: $(Test-Path "$data\library\keepsake.txt")"
  $w = Wizard
  "wizard open: $([bool]$w)"
  if ($w) {
    if ($action -eq 'cancel') { Click $w 'Cancel'; Start-Sleep 2; $q = Wizard; if ($q) { Click $q '^Yes|OK' } }
    else { 1..8 | % { $x = Wizard; if ($x) { Click $x '^(&?Next|&?Uninstall|I &?Agree|&?Finish)' }; Start-Sleep 3 } }
  }
  Start-Sleep 5
  "AFTER: app there: $(Test-Path $app.FullName) | install folder there: $(Test-Path $app.DirectoryName) | data there: $(Test-Path "$data\library\keepsake.txt")"
  Get-Process | ? { $_.Name -match 'Flagship|^Un' } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep 2
}
$old = (Get-ChildItem old\*.exe | select -First 1).FullName
$new = (Get-ChildItem -Recurse -Filter '*win-x64.exe' | ? { $_.FullName -notmatch '\\old\\' } | select -First 1).FullName
Case 'OLD 0.7.1' $old 'delete-data' 'cancel'
Case 'NEW' $new 'delete-data' 'cancel'
Case 'NEW' $new 'keep' 'confirm'
Case 'NEW' $new 'delete-data' 'confirm'
