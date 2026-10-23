# Tiny UI driver for end-to-end checks on the emulator: find elements by
# text / content description (uiautomator dump), tap, type, screenshot, and
# fail on app crashes. Dot-source it: . .\e2e\driver.ps1
$script:adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
$script:shots = Join-Path $PSScriptRoot 'shots'
New-Item -ItemType Directory -Force $script:shots | Out-Null
$script:pkg = 'com.dittyrevival.app'

function Ui {
  # uiautomator can refuse to dump while a video is animating; retry, and
  # return an empty tree rather than null so callers just see "not found".
  for ($i = 0; $i -lt 4; $i++) {
    & $script:adb shell rm -f /sdcard/ui.xml 2>&1 | Out-Null
    & $script:adb shell uiautomator dump /sdcard/ui.xml 2>&1 | Out-Null
    $raw = & $script:adb shell cat /sdcard/ui.xml 2>$null
    if ($raw -match '<hierarchy') { return [xml]$raw }
    Start-Sleep -Milliseconds 500
  }
  [xml]'<hierarchy/>'
}

function SwipeUp { & $script:adb shell input swipe 540 1700 540 700 300; Start-Sleep -Milliseconds 700 }

function Find-Node([string]$label, [switch]$Contains) {
  $nodes = (Ui).SelectNodes('//node')
  foreach ($n in $nodes) {
    $t = $n.GetAttribute('text'); $d = $n.GetAttribute('content-desc')
    if (($Contains -and (($t -and $t.Contains($label)) -or ($d -and $d.Contains($label)))) -or (-not $Contains -and ($t -eq $label -or $d -eq $label))) { return $n }
  }
  $null
}

function Center($node) {
  $m = [regex]::Match($node.GetAttribute('bounds'), '\[(\d+),(\d+)\]\[(\d+),(\d+)\]')
  @([int](([int]$m.Groups[1].Value + [int]$m.Groups[3].Value) / 2), [int](([int]$m.Groups[2].Value + [int]$m.Groups[4].Value) / 2))
}

function Tap([string]$label, [switch]$Contains, [int]$timeoutSec = 15) {
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $deadline) {
    $n = Find-Node $label -Contains:$Contains
    if ($n) { $c = Center $n; & $script:adb shell input tap $c[0] $c[1]; Start-Sleep -Milliseconds 900; return }
    Start-Sleep -Milliseconds 700
  }
  throw "not found on screen: '$label'"
}

# Tap something that should navigate, and re-tap if the screen didn't change
# (a tap can be swallowed while the previous screen is still settling).
function Go([string]$label, [string]$expect, [int]$tries = 3) {
  for ($i = 0; $i -lt $tries; $i++) {
    Tap $label
    $deadline = (Get-Date).AddSeconds(6)
    while ((Get-Date) -lt $deadline) { if (Find-Node $expect) { return }; Start-Sleep -Milliseconds 600 }
  }
  throw "'$label' did not lead to '$expect'"
}

# Scroll down until a label is on screen, then tap it.
function Tap-Scrolling([string]$label, [int]$maxSwipes = 6) {
  for ($i = 0; $i -le $maxSwipes; $i++) {
    if (Find-Node $label) { Tap $label; return }
    SwipeUp
  }
  throw "not found after scrolling: '$label'"
}

function Wait-For([string]$label, [switch]$Contains, [int]$timeoutSec = 20) {
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $deadline) { if (Find-Node $label -Contains:$Contains) { return }; Start-Sleep -Milliseconds 800 }
  throw "timed out waiting for '$label'"
}

function Has([string]$label, [switch]$Contains) { [bool](Find-Node $label -Contains:$Contains) }

function TypeText([string]$text) { & $script:adb shell input text ($text -replace ' ', '%s'); Start-Sleep -Milliseconds 600 }
function Back { & $script:adb shell input keyevent 4; Start-Sleep -Milliseconds 900 }
function Shot([string]$name) { & $script:adb exec-out screencap -p > (Join-Path $script:shots "$name.png") }

function Assert-NoCrash {
  $log = & $script:adb logcat -d -b crash 2>&1 | Out-String
  if ($log -match "Process: $script:pkg") { throw "APP CRASHED:`n$log" }
}

function Restart-App {
  # Close anything left on top (photo picker, share sheet, camera) first.
  & $script:adb shell input keyevent 3
  foreach ($p in $script:pkg, 'com.google.android.providers.media.module', 'com.android.intentresolver', 'com.android.camera2') { & $script:adb shell am force-stop $p }
  & $script:adb logcat -c -b crash 2>&1 | Out-Null
  & $script:adb shell am start -S --activity-clear-task -n "$script:pkg/.MainActivity" 2>&1 | Out-Null
  # Taps during the splash -> main transition get dropped: wait for the
  # main screen to settle first.
  Wait-For 'new ditty' -timeoutSec 20
  Start-Sleep 1
}

function Check([string]$name, [scriptblock]$body) {
  try { & $body; Assert-NoCrash; Write-Host "PASS  $name" -ForegroundColor Green; $true }
  catch { Shot "FAIL_$($name -replace '\W','_')"; Write-Host "FAIL  $name : $($_.Exception.Message)" -ForegroundColor Red; $false }
}
