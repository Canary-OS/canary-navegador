# Instalador grafico de Canary Navegador 1.6.0 (idea de Sergio):
# imagen del navegador, boton Siguiente, terminos y condiciones
# de uso y barra de progreso avanzando mientras se instala, como
# un programa normal. La actualizacion automatica NO pasa por
# aqui: sigue silenciosa con Instalar-CanaryNavegador.bat /AUTO.
# 1.5.9 (foto Sergio: «Windows o el antivirus bloquean la carpeta
# tras 10 intentos»): ya NO se renombra ni se borra la carpeta vieja
# en uso. Se instala en carpeta NUEVA versionada al lado
# (CanaryNavegador-1.6.0), los accesos directos apuntan a la nueva y
# la vieja se limpia despues solo si se puede; si no, queda sin
# molestar. Progreso visible tambien en /AUTO y registro en
# %LOCALAPPDATA%\Temp\canary-instalador.log (ruta real, foto Sergio:
# con %TEMP% salia sin la carpeta Temp y el log no existia).
param([switch]$Auto)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$Version = '1.6.0'
$Origen = Split-Path -Parent $MyInvocation.MyCommand.Path
$Base = $env:LOCALAPPDATA
$DestinoViejo = Join-Path $Base 'CanaryNavegador'
$Destino = Join-Path $Base ('CanaryNavegador-' + $Version)
# Ruta real siempre: %LOCALAPPDATA%\Temp\canary-instalador.log.
# No usar $env:TEMP a secas: en la maquina de Sergio resolvia a
# AppData\Local sin Temp y el registro no existia.
$CarpetaTemp = Join-Path $env:LOCALAPPDATA 'Temp'
if (-not (Test-Path $CarpetaTemp)) { New-Item -ItemType Directory -Path $CarpetaTemp -Force | Out-Null }
$Registro = Join-Path $CarpetaTemp 'canary-instalador.log'
if (-not (Test-Path $Registro)) { New-Item -ItemType File -Path $Registro -Force | Out-Null }
function Registrar($texto) {
  try { Add-Content -LiteralPath $Registro -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $texto) } catch {}
}
Registrar "Instalador $Version iniciado (Auto=$Auto) origen=$Origen destino=$Destino"
$App = $null
if (Test-Path (Join-Path $Origen 'CanaryNavegador-win32-x64\CanaryNavegador.exe')) {
  $App = Join-Path $Origen 'CanaryNavegador-win32-x64'
} elseif (Test-Path (Join-Path $Origen 'CanaryNavegador.exe')) {
  $App = $Origen
}

$Terminos = @"
TÉRMINOS Y CONDICIONES DE USO — Canary Navegador $Version

1. Qué es. Canary Navegador es el navegador de CanaryOS Lite,
   hecho entre Sergio y Yago. Se ofrece gratis y tal cual, sin
   garantía de ningún tipo.

2. Uso. Puedes instalarlo y usarlo en tus ordenadores para
   navegar por internet. Eres responsable de lo que hagas con
   él y de cumplir la ley y las normas de las páginas que
   visites.

3. Tus datos. Tus favoritos, historial, descargas y ajustes se
   guardan en tu propio ordenador (%APPDATA%\canary-navegador).
   Canary Navegador no envía tus datos a ningún servidor propio:
   solo se conecta a las páginas que tú abras y, si dejas la
   actualización automática activada, a GitHub
   (Canary-OS/canary-navegador) para comprobar si hay una
   versión nueva y descargarla. Puedes apagarla en
   Configuración.

4. Bloqueador de anuncios. Incluye un bloqueador propio de
   anuncios y rastreo. Es una lista corta: puede que algún
   anuncio se cuele o que alguna página no se vea del todo bien.

5. Sin firma digital. El instalador no lleva firma de pago, así
   que Windows SmartScreen puede avisar al abrirlo. Si lo has
   descargado de la página oficial de GitHub de Canary-OS,
   pulsa «Más información» y «Ejecutar de todas formas».

6. Desinstalación. Puedes quitarlo cuando quieras con
   Desinstalar-CanaryNavegador.bat, dentro de la carpeta de
   instalación. Tus favoritos e historial se quedan guardados
   por si vuelves.

Al pulsar «Siguiente» aceptas estos términos y condiciones.
"@

# ---------- Ventana ----------
$form = New-Object System.Windows.Forms.Form
$form.Text = "Instalar Canary Navegador $Version"
$form.Size = New-Object System.Drawing.Size(720, 500)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.BackColor = [System.Drawing.Color]::FromArgb(32, 33, 36)
$form.ForeColor = [System.Drawing.Color]::White
$icoRuta = Join-Path $Origen 'canary-navegador.ico'
if (Test-Path $icoRuta) { try { $form.Icon = New-Object System.Drawing.Icon($icoRuta) } catch {} }

# Imagen del navegador a la izquierda, en todas las paginas.
$panelImagen = New-Object System.Windows.Forms.Panel
$panelImagen.Location = New-Object System.Drawing.Point(0, 0)
$panelImagen.Size = New-Object System.Drawing.Size(220, 500)
$panelImagen.BackColor = [System.Drawing.Color]::FromArgb(24, 25, 28)
$form.Controls.Add($panelImagen)
$imagen = New-Object System.Windows.Forms.PictureBox
$imagen.Location = New-Object System.Drawing.Point(20, 70)
$imagen.Size = New-Object System.Drawing.Size(180, 180)
$imagen.SizeMode = 'Zoom'
$pngRuta = Join-Path $Origen 'canary-navegador.png'
if (Test-Path $pngRuta) { try { $imagen.Image = [System.Drawing.Image]::FromFile($pngRuta) } catch {} }
$panelImagen.Controls.Add($imagen)
$pieImagen = New-Object System.Windows.Forms.Label
$pieImagen.Text = "Canary Navegador`n$Version para Windows"
$pieImagen.Font = New-Object System.Drawing.Font('Segoe UI', 12, [System.Drawing.FontStyle]::Bold)
$pieImagen.ForeColor = [System.Drawing.Color]::FromArgb(255, 213, 79)
$pieImagen.TextAlign = 'MiddleCenter'
$pieImagen.Location = New-Object System.Drawing.Point(10, 270)
$pieImagen.Size = New-Object System.Drawing.Size(200, 60)
$panelImagen.Controls.Add($pieImagen)

function Nueva-Pagina {
  $p = New-Object System.Windows.Forms.Panel
  $p.Location = New-Object System.Drawing.Point(220, 0)
  $p.Size = New-Object System.Drawing.Size(500, 405)
  $p.Visible = $false
  $form.Controls.Add($p)
  return $p
}
function Nuevo-Titulo($pagina, $texto) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $texto
  $l.Font = New-Object System.Drawing.Font('Segoe UI', 16, [System.Drawing.FontStyle]::Bold)
  $l.Location = New-Object System.Drawing.Point(30, 30)
  $l.Size = New-Object System.Drawing.Size(440, 40)
  $pagina.Controls.Add($l)
  return $l
}
function Nuevo-Texto($pagina, $texto, $y, $alto) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $texto
  $l.Font = New-Object System.Drawing.Font('Segoe UI', 11)
  $l.Location = New-Object System.Drawing.Point(30, $y)
  $l.Size = New-Object System.Drawing.Size(440, $alto)
  $pagina.Controls.Add($l)
  return $l
}

# Pagina 1: bienvenida
$pagBienvenida = Nueva-Pagina
[void](Nuevo-Titulo $pagBienvenida 'Bienvenido a Canary Navegador')
[void](Nuevo-Texto $pagBienvenida ("Este asistente instalará Canary Navegador $Version en tu " +
  "ordenador, como un programa normal.`n`n" +
  "Se instala solo en tu usuario, sin pedir administrador, y crea " +
  "accesos directos en el Escritorio y en el menú Inicio.`n`n" +
  "Carpeta de instalación:`n$Destino`n`n" +
  "Pulsa «Siguiente» para continuar.") 90 260)

# Pagina 2: terminos y condiciones
$pagTerminos = Nueva-Pagina
[void](Nuevo-Titulo $pagTerminos 'Términos y condiciones de uso')
$cajaTerminos = New-Object System.Windows.Forms.TextBox
$cajaTerminos.Multiline = $true
$cajaTerminos.ReadOnly = $true
$cajaTerminos.ScrollBars = 'Vertical'
$cajaTerminos.Text = $Terminos
$cajaTerminos.Font = New-Object System.Drawing.Font('Segoe UI', 10)
$cajaTerminos.Location = New-Object System.Drawing.Point(30, 85)
$cajaTerminos.Size = New-Object System.Drawing.Size(440, 260)
$cajaTerminos.BackColor = [System.Drawing.Color]::FromArgb(48, 49, 52)
$cajaTerminos.ForeColor = [System.Drawing.Color]::White
$pagTerminos.Controls.Add($cajaTerminos)
$acepto = New-Object System.Windows.Forms.CheckBox
$acepto.Text = 'Acepto los términos y condiciones de uso'
$acepto.Font = New-Object System.Drawing.Font('Segoe UI', 11)
$acepto.Location = New-Object System.Drawing.Point(30, 360)
$acepto.Size = New-Object System.Drawing.Size(440, 30)
$pagTerminos.Controls.Add($acepto)

# Pagina 3: instalando, con barra de progreso
$pagInstalando = Nueva-Pagina
[void](Nuevo-Titulo $pagInstalando 'Instalando Canary Navegador…')
$estado = Nuevo-Texto $pagInstalando 'Preparando…' 110 30
$barra = New-Object System.Windows.Forms.ProgressBar
$barra.Location = New-Object System.Drawing.Point(30, 160)
$barra.Size = New-Object System.Drawing.Size(440, 28)
$barra.Minimum = 0
$barra.Maximum = 100
$barra.Value = 0
$pagInstalando.Controls.Add($barra)
$porcentaje = Nuevo-Texto $pagInstalando '0 %' 200 30
$porcentaje.Font = New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)
$detalle = Nuevo-Texto $pagInstalando '' 240 60

# Pagina 4: fin
$pagFin = Nueva-Pagina
[void](Nuevo-Titulo $pagFin '¡Instalación terminada!')
[void](Nuevo-Texto $pagFin ("Canary Navegador $Version ya está instalado.`n`n" +
  "Lo tienes en el Escritorio y en el menú Inicio, con su logo.`n`n" +
  "Para desinstalarlo: Desinstalar-CanaryNavegador.bat dentro de " +
  "la carpeta de instalación.") 90 170)
$abrirAhora = New-Object System.Windows.Forms.CheckBox
$abrirAhora.Text = 'Abrir Canary Navegador ahora'
$abrirAhora.Checked = $true
$abrirAhora.Font = New-Object System.Drawing.Font('Segoe UI', 11)
$abrirAhora.Location = New-Object System.Drawing.Point(30, 300)
$abrirAhora.Size = New-Object System.Drawing.Size(440, 30)
$pagFin.Controls.Add($abrirAhora)

# Botones de abajo: Atras / Siguiente / Cancelar
function Nuevo-Boton($texto, $x) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $texto
  $b.Font = New-Object System.Drawing.Font('Segoe UI', 11)
  $b.Location = New-Object System.Drawing.Point($x, 420)
  $b.Size = New-Object System.Drawing.Size(120, 36)
  $b.BackColor = [System.Drawing.Color]::FromArgb(60, 64, 67)
  $b.ForeColor = [System.Drawing.Color]::White
  $b.FlatStyle = 'Flat'
  $form.Controls.Add($b)
  return $b
}
$btnAtras = Nuevo-Boton 'Atrás' 330
$btnSiguiente = Nuevo-Boton 'Siguiente' 460
$btnCancelar = Nuevo-Boton 'Cancelar' 590
$btnSiguiente.BackColor = [System.Drawing.Color]::FromArgb(26, 115, 232)

$script:pagina = 0
$script:instalando = $false
$script:terminado = $false
$paginas = @($pagBienvenida, $pagTerminos, $pagInstalando, $pagFin)

function Mostrar-Pagina($n) {
  $script:pagina = $n
  for ($i = 0; $i -lt $paginas.Count; $i++) { $paginas[$i].Visible = ($i -eq $n) }
  $btnAtras.Enabled = ($n -eq 1)
  $btnCancelar.Enabled = (-not $script:instalando -and $n -lt 3)
  $btnSiguiente.Enabled = $true
  if ($n -eq 1) { $btnSiguiente.Enabled = $acepto.Checked }
  if ($n -eq 2) { $btnSiguiente.Enabled = $false; $btnAtras.Enabled = $false; $btnCancelar.Enabled = $false }
  if ($n -eq 3) { $btnSiguiente.Text = 'Finalizar'; $btnCancelar.Visible = $false; $btnAtras.Visible = $false }
  else { $btnSiguiente.Text = 'Siguiente' }
}
$acepto.Add_CheckedChanged({ if ($script:pagina -eq 1) { $btnSiguiente.Enabled = $acepto.Checked } })
$btnAtras.Add_Click({ if ($script:pagina -eq 1) { Mostrar-Pagina 0 } })
$btnCancelar.Add_Click({ $form.Close() })
$form.Add_FormClosing({ if ($script:instalando) { $_.Cancel = $true } })

function Poner-Progreso($fraccion, $textoEstado, $textoDetalle) {
  $pct = [Math]::Max(0, [Math]::Min(100, [int][Math]::Round($fraccion * 100)))
  $barra.Value = $pct
  $porcentaje.Text = "$pct %"
  if ($textoEstado) { $estado.Text = $textoEstado }
  if ($null -ne $textoDetalle) { $detalle.Text = $textoDetalle }
  [System.Windows.Forms.Application]::DoEvents()
}

function Instalar {
  if (-not $App) {
    throw 'No encuentro la carpeta CanaryNavegador-win32-x64. Descomprime el ZIP entero y deja este instalador junto a esa carpeta.'
  }
  $script:instalando = $true
  Mostrar-Pagina 2
  try {
    Poner-Progreso 0.01 'Cerrando Canary Navegador si estaba abierto…' ''
    for ($i = 0; $i -lt 20; $i++) {
      $procesos = Get-Process -Name 'CanaryNavegador' -ErrorAction SilentlyContinue
      if (-not $procesos) { break }
      $procesos | Stop-Process -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 500
      [System.Windows.Forms.Application]::DoEvents()
    }
    if (Get-Process -Name 'CanaryNavegador' -ErrorAction SilentlyContinue) {
      throw 'Canary Navegador sigue abierto y no se pudo cerrar en 10 segundos. Ciérralo a mano y reintenta; no se ha tocado tu instalación.'
    }
    # Carpeta nueva versionada: si un intento anterior de esta misma
    # version dejo la suya bloqueada, se usa otra con sufijo unico.
    # Nunca se toca la carpeta vieja para poder instalar.
    if ((Test-Path $Destino) -and ((Resolve-Path $App).Path -ne $Destino)) {
      try { Remove-Item -LiteralPath $Destino -Recurse -Force -ErrorAction Stop }
      catch {
        $Destino = $Destino + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
        Registrar "carpeta $Version anterior bloqueada; destino nuevo: $Destino"
      }
    }
    $script:destinoFinal = $Destino
    $Temporal = $Destino + '.nuevo-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $script:temporal = $Temporal
    if ((Resolve-Path $App).Path -ne $Destino) {
      New-Item -ItemType Directory -Path $Temporal -Force | Out-Null
      # Copia archivo a archivo en trozos: la barra avanza de verdad
      # segun los bytes copiados, tambien dentro del .exe grande.
      $archivos = @(Get-ChildItem -LiteralPath $App -Recurse -File |
        Where-Object { $_.Name -notin @('Instalar-CanaryNavegador.bat', 'Instalar-CanaryNavegador.ps1') })
      $total = ($archivos | Measure-Object -Property Length -Sum).Sum
      if (-not $total -or $total -le 0) { $total = 1 }
      $copiado = [long]0
      $buffer = New-Object byte[] (1024 * 1024)
      foreach ($archivo in $archivos) {
        $relativo = $archivo.FullName.Substring($App.Length).TrimStart('\')
        $destinoArchivo = Join-Path $Temporal $relativo
        $carpetaDestino = Split-Path -Parent $destinoArchivo
        if (-not (Test-Path $carpetaDestino)) { New-Item -ItemType Directory -Path $carpetaDestino -Force | Out-Null }
        Poner-Progreso (0.02 + 0.88 * $copiado / $total) 'Copiando archivos…' $relativo
        $entrada = [System.IO.File]::OpenRead($archivo.FullName)
        try {
          $salida = [System.IO.File]::Create($destinoArchivo)
          try {
            while (($leidos = $entrada.Read($buffer, 0, $buffer.Length)) -gt 0) {
              $salida.Write($buffer, 0, $leidos)
              $copiado += $leidos
              Poner-Progreso (0.02 + 0.88 * $copiado / $total) $null $null
            }
          } finally { $salida.Dispose() }
        } finally { $entrada.Dispose() }
      }
    }
    if ((Resolve-Path $App).Path -ne $Destino) {
      if (-not (Test-Path (Join-Path $Temporal 'CanaryNavegador.exe'))) {
        throw 'La copia nueva no trae CanaryNavegador.exe; tu instalación anterior queda intacta.'
      }
      Poner-Progreso 0.90 'Poniendo la versión nueva en su sitio…' ''
      # Solo se renombra la carpeta NUEVA recien copiada (nadie la
      # tiene en uso); la vieja ni se renombra ni se borra aqui.
      Rename-Item -LiteralPath $Temporal -NewName (Split-Path -Leaf $Destino)
      $script:temporal = $null
    }
    if (-not (Test-Path (Join-Path $Destino 'CanaryNavegador.exe'))) {
      throw 'No se encontró CanaryNavegador.exe tras instalar.'
    }
    Poner-Progreso 0.92 'Creando accesos directos con el logo…' ''
    # Logo transparente con nombre de VERSION (cache de iconos).
    $icoNombre = "canary-navegador-$Version.ico"
    $icoOrigen = Join-Path $Origen 'canary-navegador.ico'
    if (-not (Test-Path $icoOrigen)) { $icoOrigen = Join-Path $App 'canary-navegador.ico' }
    if (Test-Path $icoOrigen) {
      Copy-Item -LiteralPath $icoOrigen -Destination (Join-Path $Destino $icoNombre) -Force
      Copy-Item -LiteralPath $icoOrigen -Destination (Join-Path $Destino 'canary-navegador.ico') -Force
    }
    Get-ChildItem -LiteralPath $Destino -Filter 'canary-navegador-1.*.ico' -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -ne $icoNombre } |
      Remove-Item -Force -ErrorAction SilentlyContinue
    $ico = Join-Path $Destino $icoNombre
    if (-not (Test-Path $ico)) { $ico = Join-Path $Destino 'CanaryNavegador.exe' }
    $shell = New-Object -ComObject WScript.Shell
    function Crear-Acceso($ruta) {
      $dir = Split-Path -Parent $ruta
      if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
      if (Test-Path $ruta) { Remove-Item -LiteralPath $ruta -Force }
      $l = $shell.CreateShortcut($ruta)
      $l.TargetPath = Join-Path $Destino 'CanaryNavegador.exe'
      $l.WorkingDirectory = $Destino
      $l.Description = 'Canary Navegador, el navegador de CanaryOS'
      $l.IconLocation = $ico + ',0'
      $l.Save()
      (Get-Item -LiteralPath $ruta).LastWriteTime = Get-Date
    }
    $escritorio = [Environment]::GetFolderPath('Desktop')
    $inicio = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
    $nombres = @('Canary Navegador.lnk', 'CanaryNavegador.lnk', 'Canary Navegador para Windows.lnk')
    $carpetas = @($escritorio, (Join-Path $env:USERPROFILE 'Desktop'),
      (Join-Path $env:USERPROFILE 'OneDrive\Desktop'),
      (Join-Path $env:USERPROFILE 'OneDrive\Escritorio')) | Select-Object -Unique
    foreach ($d in $carpetas) {
      foreach ($n in $nombres) {
        $viejo = Join-Path $d $n
        if (Test-Path $viejo) { Remove-Item -LiteralPath $viejo -Force }
      }
    }
    Crear-Acceso (Join-Path $escritorio 'Canary Navegador.lnk')
    foreach ($n in $nombres) {
      $viejo = Join-Path $inicio $n
      if (Test-Path $viejo) { Remove-Item -LiteralPath $viejo -Force }
    }
    Crear-Acceso (Join-Path $inicio 'Canary Navegador.lnk')
    $anclado = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Canary Navegador.lnk'
    if (Test-Path $anclado) { Crear-Acceso $anclado }
    & "$env:SystemRoot\System32\ie4uinit.exe" -ClearIconCache 2>$null
    & "$env:SystemRoot\System32\ie4uinit.exe" -show 2>$null
    Poner-Progreso 0.97 'Dejando el desinstalador…' ''
    $desinstalador = @"
@echo off
title Desinstalar Canary Navegador
echo Se borrara Canary Navegador de $Destino y sus accesos directos.
echo Tus favoritos e historial quedan en %APPDATA%\canary-navegador
pause
taskkill /im CanaryNavegador.exe /f >nul 2>nul
del "%USERPROFILE%\Desktop\Canary Navegador.lnk" 2>nul
del "%USERPROFILE%\OneDrive\Desktop\Canary Navegador.lnk" 2>nul
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Canary Navegador.lnk" 2>nul
del "%APPDATA%\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Canary Navegador.lnk" 2>nul
cd /d %TEMP%
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\CanaryNavegador" /f >nul 2>nul
rmdir /s /q "$Destino"
rmdir /s /q "%LOCALAPPDATA%\CanaryNavegador" 2>nul
echo Desinstalado.
pause
"@
    Set-Content -LiteralPath (Join-Path $Destino 'Desinstalar-CanaryNavegador.bat') -Value $desinstalador -Encoding ASCII
    # 1.5.9: entrada en «Aplicaciones instaladas» (HKCU).
    try {
      $clave = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\CanaryNavegador'
      New-Item -Path $clave -Force | Out-Null
      Set-ItemProperty -Path $clave -Name DisplayName -Value 'Canary Navegador'
      Set-ItemProperty -Path $clave -Name DisplayVersion -Value $Version
      Set-ItemProperty -Path $clave -Name Publisher -Value 'CanaryOS'
      Set-ItemProperty -Path $clave -Name InstallLocation -Value $Destino
      Set-ItemProperty -Path $clave -Name UninstallString -Value (Join-Path $Destino 'Desinstalar-CanaryNavegador.bat')
      Set-ItemProperty -Path $clave -Name NoModify -Value 1 -Type DWord
      Set-ItemProperty -Path $clave -Name NoRepair -Value 1 -Type DWord
    } catch { Registrar ('registro desinstalacion no escrito: ' + $_.Exception.Message) }
    # Limpieza opcional de carpetas viejas (la clasica y versionadas
    # anteriores): si Windows/antivirus aun las bloquean, quedan sin
    # molestar y la instalacion NO falla por eso.
    Poner-Progreso 0.98 'Limpiando la versión anterior si se puede…' ''
    $candidatas = @(Get-ChildItem -LiteralPath $Base -Directory -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -eq 'CanaryNavegador' -or $_.Name -like 'CanaryNavegador-*' })
    foreach ($vieja in $candidatas) {
      if ($vieja.FullName -eq $Destino) { continue }
      if ($App -and $App.StartsWith($vieja.FullName)) { continue }
      try { Remove-Item -LiteralPath $vieja.FullName -Recurse -Force -ErrorAction Stop; Registrar ("carpeta vieja limpiada: " + $vieja.FullName) }
      catch { Registrar ("carpeta vieja no borrada, queda sin molestar: " + $vieja.FullName) }
    }
    Registrar 'Instalación terminada bien.'
    Poner-Progreso 1.0 'Instalación terminada.' ''
    $script:instalando = $false
    $script:terminado = $true
    Mostrar-Pagina 3
  } catch {
    Registrar ('ERROR: ' + $_.Exception.Message)
    if ($script:temporal -and (Test-Path $script:temporal)) {
      try { Remove-Item -LiteralPath $script:temporal -Recurse -Force } catch {}
    }
    $script:instalando = $false
    [System.Windows.Forms.MessageBox]::Show(
      "No se pudo instalar Canary Navegador.`n`n" + $_.Exception.Message + "`n`nRegistro: $Registro",
      'Instalar Canary Navegador', 'OK', 'Error') | Out-Null
    Mostrar-Pagina 0
  }
}

function Abrir-Navegador {
  $carpeta = $Destino
  if ($script:destinoFinal) { $carpeta = $script:destinoFinal }
  $proc = Start-Process -FilePath (Join-Path $carpeta 'CanaryNavegador.exe') -WorkingDirectory $carpeta -PassThru
  Start-Sleep -Seconds 3
  if ($proc.HasExited) { throw "Canary Navegador se cerró nada más abrir (código $($proc.ExitCode)). Registro: $Registro" }
  Registrar 'Navegador reabierto y vivo tras 3 segundos.'
}
$btnSiguiente.Add_Click({
  if ($script:pagina -eq 0) { Mostrar-Pagina 1 }
  elseif ($script:pagina -eq 1) { if ($acepto.Checked) { Instalar } }
  elseif ($script:pagina -eq 3) {
    if ($abrirAhora.Checked) {
      try { Abrir-Navegador } catch {
        [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Instalar Canary Navegador', 'OK', 'Error') | Out-Null
      }
    }
    $form.Close()
  }
})

Mostrar-Pagina 0
if ($Auto) {
  $acepto.Checked = $true
  $form.Add_Shown({
    Instalar
    if ($script:terminado) {
      try { Abrir-Navegador } catch {
        [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Instalar Canary Navegador', 'OK', 'Error') | Out-Null
      }
      $form.Close()
    }
  })
}
[void]$form.ShowDialog()
if ($script:terminado) { exit 0 } else { exit 2 }
