#!/bin/sh
# Construir Canary Navegador 1.6.0 en Linux (como se hizo aquí).
# Requisitos: Node.js 22+, makensis (NSIS 3) en el PATH o NSISDIR.
set -e
cd "$(dirname "$0")/.."
npm install --ignore-scripts --no-audit --no-fund
npm run probar
npm run empaquetar-windows
npm run endurecer-fuses
cd instalador
makensis canary-navegador.nsi
cd ..
echo "Instalador listo: dist/CanaryNavegador-Instalar-1.6.0.exe"
sha256sum dist/CanaryNavegador-Instalar-1.6.0.exe
