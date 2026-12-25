@echo off
rem Construir Canary Navegador 1.6.0 en el PC de Sergio (Windows).
rem Requisitos: Node.js 22+ y NSIS 3 (makensis en el PATH).
setlocal
cd /d "%~dp0.."
call npm install --ignore-scripts --no-audit --no-fund || exit /b 1
call npm run probar || exit /b 1
call npm run empaquetar-windows || exit /b 1
call npm run endurecer-fuses || exit /b 1
cd instalador
makensis canary-navegador.nsi || exit /b 1
cd ..
echo.
echo Instalador listo: dist\CanaryNavegador-Instalar-1.6.0.exe
certutil -hashfile dist\CanaryNavegador-Instalar-1.6.0.exe SHA256
endlocal
