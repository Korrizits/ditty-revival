# End-to-end checks of the app on the emulator against the local backend.
# Prereqs: emulator running, app installed, backend on :8080, and the test
# media from e2e\media pushed to /sdcard/Movies and /sdcard/Pictures.
param([string[]]$Only)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'driver.ps1')
$backendLog = Join-Path $PSScriptRoot '..\..\backend\logs\backend.log'
function BackendSaw([string]$pattern) { (Get-Content $backendLog -Tail 40 | Select-String -Pattern $pattern -Quiet) }

function New-Ditty([string]$text) {
  Restart-App
  Tap 'new ditty'
  Wait-For 'type your message'
  Tap 'type your message'
  TypeText $text
  Back # hide the keyboard
}

function Render-And-Wait {
  Tap 'NEXT'
  Wait-For 'Share' -timeoutSec 90
  if (-not (Has 'POST') -and -not (Has 'SAVE PRIVATE')) { throw 'share screen without the post button' }
}

# Known starting state: onboarding done, pointed at the local backend
# (a failed run can leave a bad server address saved).
$prefsFile = Join-Path $PSScriptRoot 'settings.xml'
Set-Content $prefsFile -NoNewline -Encoding utf8NoBOM -Value "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>`n<map>`n    <boolean name=`"onboarded`" value=`"true`" />`n    <string name=`"backend`">http://10.0.2.2:8080</string>`n</map>`n"
& $script:adb shell am force-stop $script:pkg
& $script:adb push $prefsFile /data/local/tmp/settings.xml 2>&1 | Out-Null
& $script:adb shell "run-as $script:pkg mkdir -p shared_prefs; run-as $script:pkg cp /data/local/tmp/settings.xml shared_prefs/settings.xml"
if ((Invoke-WebRequest -Uri 'http://localhost:8080/health' -UseBasicParsing -TimeoutSec 5).StatusCode -ne 200) { throw 'backend is not running on :8080' }

$results = [ordered]@{}
$tests = [ordered]@{
  'song home tabs and explore' = {
    New-Ditty 'hello'
    Tap 'tap to change song'
    foreach ($t in 'HOTTEST', 'EXPLORE', 'MY SONGS', 'Alouette') { Wait-For $t }
    Tap 'EXPLORE'
    Tap 'HOLIDAY'
    Tap 'Jingle Bells'
    Wait-For 'Jingle Bells'
    if (-not (Has 'tap to change song')) { throw 'did not return to composition' }
  }
  'sung preview plays' = {
    New-Ditty 'pizza pasta'
    Tap 'play'
    Wait-For 'pause' -timeoutSec 30
    if (-not (BackendSaw 'GET /song/play\.mp4.* -> 200')) { throw 'backend never served the preview' }
    Tap 'pause'
  }
  'render without background, post to feed' = {
    New-Ditty 'no background test'
    Tap 'NEXT'
    Wait-For 'LIBRARY'
    Render-And-Wait
    if (-not (BackendSaw 'GET /song/video\.mp4.* -> 200')) { throw 'backend did not render the video' }
    Shot 'share_screen'
    Tap 'POST'
    Wait-For 'Home'
    Wait-For '♪ Text Me Back' # the new post's card in the feed
  }
  'render with gallery video, save private' = {
    New-Ditty 'video background'
    Tap 'NEXT'
    Tap 'pick a video from your gallery'
    Tap 'Video taken on' -Contains
    Wait-For 'clip added'
    Shot 'enhance_with_clip'
    Render-And-Wait
    if (-not (BackendSaw 'POST /song/video\.mp4.* -> 200')) { throw 'backend did not get the background upload' }
    Tap 'keep it private' # label row; tap the switch next to it
    Wait-For 'SAVE PRIVATE'
    Tap 'SAVE PRIVATE'
    Wait-For 'Home'
    Go 'My Profile' 'POSTS'
    Tap 'PRIVATE'
    Wait-For 'VIDEO BACKGROUND'
  }
  'render with gif, save to gallery' = {
    New-Ditty 'gif background'
    Tap 'NEXT'
    Tap 'GIFS'
    Tap 'add a gif that syncs to your text'
    Tap 'taken on' -Contains
    Wait-For 'GIF added'
    Render-And-Wait
    if (-not (BackendSaw 'POST /song/video\.mp4.* -> 200')) { throw 'backend did not get the gif upload' }
    $before = @(& $script:adb shell content query --uri content://media/external/video/media --projection _display_name | Select-String 'ditty_').Count
    SwipeUp # share options sit below the preview
    Tap 'save'
    Start-Sleep 2
    $after = @(& $script:adb shell content query --uri content://media/external/video/media --projection _display_name | Select-String 'ditty_').Count
    if ($after -le $before) { throw 'video was not saved to the gallery' }
    Tap 'POST'
    Wait-For 'Home'
  }
  'record with the camera' = {
    New-Ditty 'record test'
    Tap 'NEXT'
    Tap 'RECORD'
    Tap 'record a new one'
    Tap 'Shutter' -timeoutSec 20 # start
    Start-Sleep 3
    Tap 'Shutter' # stop
    if (Find-Node 'Done') { Tap 'Done' }
    Wait-For 'clip added' -timeoutSec 20
    Render-And-Wait
    if (-not (BackendSaw 'POST /song/video\.mp4.* -> 200')) { throw 'backend did not get the recording' }
    Tap 'POST'
    Wait-For 'Home'
  }
  'share sheet opens' = {
    New-Ditty 'share me'
    Tap 'NEXT'
    Render-And-Wait
    SwipeUp
    Tap 'more'
    Start-Sleep 2
    Shot 'share_sheet'
    if ((& $script:adb shell dumpsys activity activities | Select-String 'topResumedActivity' | Out-String) -notmatch 'ChooserActivity|chooser|intentresolver') { throw 'share sheet did not open' }
    Back
    Tap 'POST'
    Wait-For 'Home'
  }
  'watch and delete a ditty' = {
    Restart-App
    Go 'My Profile' 'POSTS'
    Tap 'POSTS'
    $before = @(& $script:adb shell run-as $script:pkg cat files/dittys.json | ConvertFrom-Json).Count
    Tap-Scrolling 'SHARE ME'
    Wait-For 'share'
    Shot 'watch'
    Tap 'delete'
    Wait-For 'POSTS'
    $after = @(& $script:adb shell run-as $script:pkg cat files/dittys.json | ConvertFrom-Json).Count
    if ($after -ne $before - 1) { throw "expected $($before - 1) dittys after delete, found $after" }
  }
  'discover, activity, profile tabs' = {
    Restart-App
    Go 'Discover' 'CLASSICAL'
    Tap 'CLASSICAL'
    Tap 'Für Elise'
    Wait-For 'Für Elise'
    if (-not (Has 'tap to change song')) { throw 'discover did not start a ditty' }
    Back
    Tap 'Activity'
    Wait-For 'no activity yet'
    Tap 'My Profile'
    foreach ($t in 'POSTS', 'PRIVATE', 'LIKED') { Wait-For $t }
    Tap 'LIKED'
    Wait-For 'no likes yet'
  }
  'settings and server errors' = {
    Restart-App
    Go 'My Profile' 'POSTS'
    Tap 'settings'
    Wait-For 'Connected:' -Contains
    Shot 'settings'
    # Point at a dead server, check the app explains it, then restore.
    $field = Find-Node 'http://10.0.2.2:8080'
    $c = Center $field
    & $script:adb shell input tap $c[0] $c[1]
    & $script:adb shell input keyevent KEYCODE_MOVE_END
    1..40 | ForEach-Object { & $script:adb shell input keyevent KEYCODE_DEL }
    TypeText 'http://10.0.2.2:9'
    Back
    Tap 'SAVE'
    Tap 'Discover'
    Wait-For "Can't reach the server" -Contains -timeoutSec 25
    Wait-For 'TRY AGAIN'
    Shot 'server_error'
    Tap 'server settings'
    $field = Find-Node 'http://10.0.2.2:9'
    $c = Center $field
    & $script:adb shell input tap $c[0] $c[1]
    & $script:adb shell input keyevent KEYCODE_MOVE_END
    1..40 | ForEach-Object { & $script:adb shell input keyevent KEYCODE_DEL }
    TypeText 'http://10.0.2.2:8080'
    Back
    Tap 'SAVE'
    Tap 'Discover'
    Wait-For 'HOLIDAY' -timeoutSec 20
  }
}

foreach ($name in $tests.Keys) {
  if ($Only -and -not ($Only | Where-Object { $name -like "*$_*" })) { continue }
  $results[$name] = Check $name $tests[$name]
}
$pass = ($results.Values | Where-Object { $_ }).Count
Write-Host "`n$pass / $($results.Count) passed"
