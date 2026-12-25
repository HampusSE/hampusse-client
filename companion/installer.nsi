Unicode true
RequestExecutionLevel user
Name "HampusSE Companion"
OutFile "..\dist\HampusSE-Companion-Setup.exe"
InstallDir "$LOCALAPPDATA\HampusSE Companion"
Icon "..\build\client.ico"
UninstallIcon "..\build\client.ico"
ShowInstDetails nevershow
ShowUninstDetails nevershow

!define HOST "Software\Google\Chrome\NativeMessagingHosts\se.hampusse.gota"
!define BRAVE "Software\Chromium\NativeMessagingHosts\se.hampusse.gota"
!define APP "Software\Microsoft\Windows\CurrentVersion\Uninstall\HampusSECompanion"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Function .onInit
  IfSilent continue
  MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Install HampusSE Companion for the current Windows user?$\r$\n$\r$\nOpen HampusSE Client in Brave or Chrome and choose Connect to start the dashboard. Close any running dashboard before updating." /SD IDCANCEL IDOK continue
  Abort
  continue:
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  File "..\build\HampusSE-Companion.exe"
  File "host.json"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${HOST}" "" "$INSTDIR\host.json"
  WriteRegStr HKCU "${BRAVE}" "" "$INSTDIR\host.json"
  WriteRegStr HKCU "${APP}" "DisplayName" "HampusSE Companion"
  WriteRegStr HKCU "${APP}" "Publisher" "HampusSE"
  WriteRegStr HKCU "${APP}" "DisplayVersion" "0.2.0"
  WriteRegStr HKCU "${APP}" "DisplayIcon" "$INSTDIR\HampusSE-Companion.exe"
  WriteRegStr HKCU "${APP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  ReadRegStr $0 HKCU "${HOST}" ""
  StrCmp $0 "$INSTDIR\host.json" 0 +2
  DeleteRegKey HKCU "${HOST}"
  ReadRegStr $0 HKCU "${BRAVE}" ""
  StrCmp $0 "$INSTDIR\host.json" 0 +2
  DeleteRegKey HKCU "${BRAVE}"
  DeleteRegKey HKCU "${APP}"
  Delete "$INSTDIR\host.json"
  Delete "$INSTDIR\HampusSE-Companion.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
