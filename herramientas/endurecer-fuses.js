// 1.5.9 (fallos 7 y 8) + 1.5.10: endurece los fuses en el
// .exe ya empaquetado. Uso:
//   node herramientas/endurecer-fuses.js <ruta a CanaryNavegador.exe>
// No se activa EnableEmbeddedAsarIntegrityValidation: exige
// incrustar el hash del asar en el binario con la herramienta
// de empaquetado (electron-forge/builder); activarlo sin ese
// hash impediría arrancar. Queda documentado como pendiente.
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const path = require('path');

async function main() {
  const exe = process.argv[2];
  if (!exe) {
    console.error('Uso: node herramientas/endurecer-fuses.js <CanaryNavegador.exe>');
    process.exit(2);
  }
  await flipFuses(path.resolve(exe), {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    // 1.5.10: NO apagar este fuse mientras las páginas internas
    // (interfaz, panel, inicio...) se sirvan con file:// desde
    // dentro de app.asar. Apagarlo en la 1.5.9 hizo que en la app
    // empaquetada file:// no alcanzara el asar: ERR_FILE_NOT_FOUND
    // y ventana en blanco en el PC de Sergio (2026-12-25).
    // Solo podrá apagarse migrando a un protocolo propio.
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: true,
    // LoadBrowserProcessSpecificV8Snapshot: se deja como venga.
  });
  console.log('Fuses endurecidos en ' + exe);
}
main().catch(e => { console.error(e); process.exit(1); });
