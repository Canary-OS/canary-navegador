; Instalador NSIS de Canary Navegador 1.5.9: .exe con el icono
; del navegador (canario amarillo). Instala por usuario en
; carpeta versionada (CanaryNavegador-1.5.9), sin admin.
; 1.5.9 (fallo 9): entrada de desinstalación en el registro
; (aparece en «Aplicaciones instaladas»), aviso antes de
; cerrar el navegador en instalación manual, y limpieza de
; TODAS las carpetas de versiones anteriores, no solo la
; inmediatamente anterior. La actualización automática llega
; con /S (silencioso NSIS) desde el propio navegador, que ya
; se ha cerrado solo antes de lanzarlo.
Unicode True
Name "Canary Navegador 1.5.9"
OutFile "..\dist\CanaryNavegador-Instalar-1.5.9.exe"
InstallDir "$LOCALAPPDATA\CanaryNavegador-1.5.9"
RequestExecutionLevel user
Icon "..\assets\canary-navegador.ico"
UninstallIcon "..\assets\canary-navegador.ico"
VIProductVersion "1.5.9.0"
VIAddVersionKey "ProductName" "Canary Navegador"
VIAddVersionKey "FileDescription" "Instalador de Canary Navegador"
VIAddVersionKey "FileVersion" "1.5.9"
VIAddVersionKey "CompanyName" "CanaryOS"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!define MUI_ICON "..\assets\canary-navegador.ico"
!define MUI_UNICON "..\assets\canary-navegador.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\CanaryNavegador.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Canary Navegador ahora"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

!define CLAVE_DESINSTALAR "Software\Microsoft\Windows\CurrentVersion\Uninstall\CanaryNavegador"

Section "Instalar"
  ; Cerrar el navegador si estaba abierto: en manual se avisa
  ; y se puede cancelar; en silencioso (/S, actualización
  ; desde el propio navegador) ya se cerró solo y esto es
  ; solo red de seguridad.
  ; ¿Está corriendo? find devuelve 0 solo si aparece (vale en
  ; Windows en cualquier idioma, a diferencia del texto INFO).
  nsExec::ExecToStack 'cmd.exe /c tasklist /fi "imagename eq CanaryNavegador.exe" | find /i "CanaryNavegador.exe" >nul'
  Pop $0
  Pop $1
  ${If} $0 == "0"
    IfSilent cerrar
    MessageBox MB_YESNO|MB_ICONQUESTION \
      "Canary Navegador está abierto y se cerrará para instalar la 1.5.9.$\n$\n¿Seguir?" \
      IDYES cerrar IDNO cancelar
    cancelar:
      Abort "Instalación cancelada."
    cerrar:
      DetailPrint "Cerrando Canary Navegador..."
      nsExec::ExecToLog 'taskkill /im CanaryNavegador.exe /f'
      Sleep 2000
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "..\dist\CanaryNavegador-win32-x64\*.*"
  File "..\assets\canary-navegador.ico"
  ; Accesos directos a la carpeta nueva, con el canario.
  Delete "$DESKTOP\Canary Navegador.lnk"
  Delete "$SMPROGRAMS\Canary Navegador.lnk"
  CreateShortcut "$DESKTOP\Canary Navegador.lnk" "$INSTDIR\CanaryNavegador.exe" "" "$INSTDIR\canary-navegador.ico" 0
  CreateShortcut "$SMPROGRAMS\Canary Navegador.lnk" "$INSTDIR\CanaryNavegador.exe" "" "$INSTDIR\canary-navegador.ico" 0
  Exec '"$SYSDIR\ie4uinit.exe" -show'
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  ; Entrada en «Aplicaciones instaladas» (HKCU, sin admin).
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "DisplayName" "Canary Navegador"
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "DisplayVersion" "1.5.9"
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "Publisher" "CanaryOS"
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "DisplayIcon" "$INSTDIR\canary-navegador.ico"
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${CLAVE_DESINSTALAR}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKCU "${CLAVE_DESINSTALAR}" "NoModify" 1
  WriteRegDWORD HKCU "${CLAVE_DESINSTALAR}" "NoRepair" 1
  ; Limpieza de TODAS las versiones anteriores (la clásica sin
  ; versión y cualquier CanaryNavegador-X.Y.Z que no sea esta).
  ; Si alguna está bloqueada, RMDir falla en silencio y queda
  ; sin molestar; la próxima actualización lo reintenta.
  DetailPrint "Limpiando versiones anteriores si se puede..."
  RMDir /r "$LOCALAPPDATA\CanaryNavegador"
  FindFirst $2 $3 "$LOCALAPPDATA\CanaryNavegador-*"
  bucle_viejas:
    StrCmp $3 "" fin_viejas
    StrCmp "$LOCALAPPDATA\$3" "$INSTDIR" siguiente_vieja
    RMDir /r "$LOCALAPPDATA\$3"
    siguiente_vieja:
    FindNext $2 $3
    Goto bucle_viejas
  fin_viejas:
  FindClose $2
  ; Actualización automática /S: reabrir solo al terminar.
  IfSilent 0 +2
    Exec '"$INSTDIR\CanaryNavegador.exe"'
SectionEnd

Section "Uninstall"
  IfSilent cerrar_desinstalar
  MessageBox MB_YESNO|MB_ICONQUESTION \
    "Se desinstalará Canary Navegador y se cerrará si está abierto.$\nTus favoritos e historial quedan en tu carpeta de usuario.$\n$\n¿Seguir?" \
    IDYES cerrar_desinstalar
  Abort "Desinstalación cancelada."
  cerrar_desinstalar:
  nsExec::ExecToLog 'taskkill /im CanaryNavegador.exe /f'
  Sleep 1000
  Delete "$DESKTOP\Canary Navegador.lnk"
  Delete "$SMPROGRAMS\Canary Navegador.lnk"
  DeleteRegKey HKCU "${CLAVE_DESINSTALAR}"
  RMDir /r "$INSTDIR"
  RMDir /r "$LOCALAPPDATA\CanaryNavegador"
SectionEnd
