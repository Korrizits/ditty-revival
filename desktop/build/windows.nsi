; Install per user. The studio, future source rebuilds, and its uninstaller
; all keep the user's data outside of the program folder.
Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 16
Name "Ditty Revival"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Ditty Revival"
BrandingText "Ditty Revival  ·  ${VERSION}"
ShowInstDetails hide
ShowUninstDetails hide
AutoCloseWindow true
AllowSkipFiles off
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Ditty Revival"
VIAddVersionKey "CompanyName" "Ditty Revival contributors"
VIAddVersionKey "FileDescription" "Ditty Revival Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Ditty Revival contributors"

!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"
!define MUI_ICON "${ARTWORK}"
!define MUI_UNICON "${ARTWORK}"
!define MUI_INSTFILESPAGE_ADDITIONALTEXT "Setting up the studio for this Windows user. Your drafts and songs stay on this PC."
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Remove Ditty Revival? This keeps the drafts and songs saved on this PC."
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\DittyRevival"

; Avoid updating or deleting an active copy. Test for exclusive read access
; without writing to the installed executable or closing the user's process.
!macro CheckStudio
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Ditty Revival"
  SetShellVarContext current
  SetRegView 64
  IfFileExists "$INSTDIR\Ditty Revival.exe" 0 done
  check:
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\Ditty Revival.exe", i 0x80000000, i 0, p 0, i 3, i 0, p 0) p .r0'
    StrCmp $0 -1 locked
    System::Call 'kernel32::CloseHandle(p r0)'
    Goto done
  locked:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close Ditty Revival before continuing." /SD IDCANCEL IDRETRY check
    Abort
  done:
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP|MB_OK "Ditty Revival needs a 64-bit version of Windows 10 or newer." /SD IDOK
    Abort
  ${EndIf}
  ; An update launches before the old main process quits. Wait for its
  ; handle to signal before touching any installed files.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPDATEPID=" $1
  ${IfNot} ${Errors}
    System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i r1) p .r2'
    ${If} $2 != 0
      System::Call 'kernel32::WaitForSingleObject(p r2, i 60000) i .r3'
      System::Call 'kernel32::CloseHandle(p r2)'
      ${If} $3 != 0
        Abort
      ${EndIf}
    ${EndIf}
  ${EndIf}
  !insertmacro CheckStudio
FunctionEnd

Function un.onInit
  !insertmacro CheckStudio
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  SetOverwrite on
  !ifdef NSIS_WIN32_MAKENSIS
    File /r "${APPDIR}\*"
  !else
    File /r "${APPDIR}/*"
  !endif
  WriteUninstaller "$INSTDIR\Uninstall Ditty Revival.exe"
  CreateShortcut "$SMPROGRAMS\Ditty Revival.lnk" "$INSTDIR\Ditty Revival.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Ditty Revival"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Ditty Revival contributors"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall Ditty Revival.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Ditty Revival.exe"
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/NORESTART" $1
  IfErrors +2
  Goto finished
  IfSilent +2
  Exec '"$INSTDIR\Ditty Revival.exe"'
  finished:
SectionEnd

Section "Uninstall"
  !include "${REMOVAL}"
  Delete "$SMPROGRAMS\Ditty Revival.lnk"
  Delete "$INSTDIR\Uninstall Ditty Revival.exe"
  DeleteRegKey HKCU "${UNINSTALL}"
  RMDir "$INSTDIR"
SectionEnd
