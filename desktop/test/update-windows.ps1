# Compile the real script, then exercise the update wait in a disposable install.
$ErrorActionPreference = 'Stop'
$work = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("ditty-update-"+[guid]::NewGuid()))
$payload = New-Item -ItemType Directory -Path (Join-Path $work.FullName 'payload')
Set-Content (Join-Path $payload.FullName 'fixture.txt') '2.0'
Set-Content (Join-Path $work.FullName 'remove.nsh') '; fixture'
$nsis = Split-Path (Get-Command makensis).Source
$icon = Join-Path $nsis 'Contrib\Graphics\Icons\arrow-install.ico'
$flags = @('/V2','/DVERSION=2.0.0',"/DAPPDIR=$($payload.FullName)","/DREMOVAL=$($work.FullName)\remove.nsh","/DARTWORK=$icon")
$source = Join-Path $PSScriptRoot '..\build\windows.nsi'
makensis @flags "/DOUTPUT=$($work.FullName)\build.exe" $source
if ($LASTEXITCODE) {throw 'Installer compilation failed'}
$script = (Get-Content $source -Raw).Replace('$LOCALAPPDATA\Programs\Ditty Revival',($work.FullName+'\isolated')).Replace('$SMPROGRAMS',$work.FullName) -replace '(?m)^  (WriteReg|DeleteReg|CreateShortcut|Exec ).*$', ''
if ($script -match 'HKCU|\$LOCALAPPDATA|\$SMPROGRAMS') {throw 'Unexpected non-test destination'}
Set-Content (Join-Path $work.FullName 'test.nsi') $script -Encoding utf8
makensis @flags "/DOUTPUT=$($work.FullName)\isolated.exe" "$($work.FullName)\test.nsi"
if ($LASTEXITCODE) {throw 'Fixture compilation failed'}
$proc = Start-Process -FilePath (Get-Command node).Source -ArgumentList '-e "setTimeout(()=>{},3000)"' -WindowStyle Hidden -PassThru
$setup = Start-Process -FilePath (Join-Path $work.FullName 'isolated.exe') -ArgumentList "/S /UPDATEPID=$($proc.Id) /NORESTART" -WindowStyle Hidden -PassThru
Start-Sleep -Milliseconds 900
$file = Join-Path $work.FullName 'isolated\fixture.txt'
if (Test-Path $file) {throw 'Installed before the studio exited'}
if (!$setup.WaitForExit(15000) -or $setup.ExitCode -ne 0) {throw 'Setup failed'}
if ((Get-Content $file) -ne '2.0') {throw 'The payload was not installed'}
Write-Output "Verified installer wait and replacement in $work"
