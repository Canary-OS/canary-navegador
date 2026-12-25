// Comprobación de actualizaciones de Canary Navegador en GitHub.
// Repos separados (0.9.6, Sergio): Windows en
// Canary-OS/canary-navegador y Linux/CanaryOS en
// Canary-OS/canaryos-navegador-linux. Cada plataforma solo mira
// su repo y solo su asset: Windows nunca ofrece el paquete
// Linux (1.4.9) ni al revés.
//
// 0.9.5: en Linux/CanaryOS el navegador se actualiza SEPARADO del
// sistema, sin CanaryOS Update y sin contraseña: se descarga el
// asset de Linux de la misma Release y se instala en
// ~/.local/share/canary-navegador/actualizado/app.asar (ver main.js).
// Asset esperado en la Release (nombre exacto, con la versión):
//   CanaryNavegador-Linux-<version>.tar.gz
//     dentro, en la raíz: app.asar (la app empaquetada completa:
//     package.json + src/ + assets/). También se acepta, como
//     alternativa, CanaryNavegador-Linux-<version>.asar suelto.
// En Windows (1.5.8) el asset es el instalador .exe con icono:
// CanaryNavegador-Instalar-<version>.exe. El .zip con .bat/.ps1
// sueltos confundia (foto Sergio 24-12-2026); solo se acepta
// como respaldo de versiones viejas.
const REPO_WINDOWS = 'canary-navegador';
const REPO_LINUX = 'canaryos-navegador-linux';
function repoDe(plataforma) {
  return plataforma === 'linux' ? REPO_LINUX : REPO_WINDOWS;
}
function urlUltimaRelease(plataforma) {
  return 'https://api.github.com/repos/Canary-OS/'
    + repoDe(plataforma) + '/releases/latest';
}
const URL_ULTIMA_RELEASE = urlUltimaRelease('win32');

function nombreAssetLinux(version) {
  return 'CanaryNavegador-Linux-' + version + '.tar.gz';
}
function nombreAssetWindows(version) {
  return 'CanaryNavegador-Instalar-' + version + '.exe';
}
function nombreAssetWindowsZip(version) {
  return 'CanaryNavegador-Instalar-' + version + '.zip';
}

// Normaliza la versión del tag: acepta v1.0.2 y también el typo
// v.1.0.2 (23-12-2026: ese punto extra hacía que la release se
// leyera como .1.0.2 = 0.1.0.2, más vieja que la instalada, y el
// navegador decía «actualizado» sin ofrecer la actualización).
function normalizarVersion(version) {
  return String(version || '').trim().replace(/^v\.?/i, '')
    .replace(/^\.+/, '');
}
function partes(version) {
  return normalizarVersion(version).split('.')
    .map(n => parseInt(n, 10) || 0);
}
// >0 si a es más nueva que b, <0 si es más vieja, 0 si son iguales.
function compararVersiones(a, b) {
  const pa = partes(a), pb = partes(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}
// Convierte la respuesta de GitHub en un estado para la interfaz.
function interpretarRelease(datos, versionActual, plataforma) {
  const esLinux = plataforma === 'linux';
  const versionNueva = normalizarVersion(datos && datos.tag_name);
  const url = datos && typeof datos.html_url === 'string' ? datos.html_url : '';
  if (!versionNueva || !new RegExp('^https://github\\.com/Canary-OS/' + repoDe(plataforma) + '/').test(url)) {
    return { estado: 'error', mensaje: 'No se pudo comprobar si hay actualización.' };
  }
  if (compararVersiones(versionNueva, versionActual) > 0) {
    const asset = elegirAsset(datos, versionNueva, plataforma);
    let mensaje = 'Hay una actualización: Canary Navegador ' + versionNueva + '.';
    if (asset) {
      mensaje += ' Se descarga sola en segundo plano; luego pulsa «Instalar» en Configuración.';
    } else if (esLinux) {
      // Claro y sin mandar a CanaryOS Update: falta publicar el
      // paquete de Linux de esa versión en la Release.
      mensaje += ' Todavía no hay paquete para Linux (CanaryOS) en esa'
        + ' versión, así que de momento no se puede instalar. No hace'
        + ' falta CanaryOS Update: en cuanto se publique '
        + nombreAssetLinux(versionNueva)
        + ', aquí mismo podrás descargarlo e instalarlo sin contraseña.';
    } else {
      mensaje = 'Canary Navegador está en su última versión para Windows ('
        + versionActual + '). La ' + versionNueva
        + ' no trae instalador de Windows, así que no se ofrece.';
      return { estado: 'actualizado', versionNueva, url, asset: null, mensaje };
    }
    // 1.5.9: sin digest SHA-256 de GitHub no se descarga nada.
    // Antes se descargaba igual y el registro decía «sha256
    // verificado» aunque no se hubiera comprobado (fallo 4).
    if (asset && !asset.sha256) {
      return { estado: 'error', versionNueva, url, asset: null,
        mensaje: 'Hay una actualización (' + versionNueva + ') pero '
          + 'GitHub no da su huella SHA-256, así que no se descarga '
          + 'por seguridad. Vuelve a intentarlo más tarde.' };
    }
    return { estado: 'nueva', versionNueva, url, asset, mensaje };
  }
  return {
    estado: 'actualizado', versionNueva, url,
    mensaje: 'Canary Navegador está actualizado (' + versionActual + ').',
  };
}
// Elige el asset de esta plataforma en la Release (solo de nuestro
// repo y solo el exacto de esta versión: si hubiera paquetes de
// versiones viejas adjuntos, no instalar uno antiguo por error).
function elegirAsset(datos, versionNueva, plataforma) {
  const assets = datos && Array.isArray(datos.assets) ? datos.assets : [];
  const esLinux = plataforma === 'linux';
  const nombres = esLinux
    ? [nombreAssetLinux(versionNueva),
       'CanaryNavegador-Linux-' + versionNueva + '.asar']
    : [nombreAssetWindows(versionNueva), nombreAssetWindowsZip(versionNueva)];
  const repo = repoDe(plataforma);
  const valido = x => x && nombres.includes(x.name || '')
    && typeof x.browser_download_url === 'string'
    && new RegExp('^https://github\\.com/Canary-OS/' + repo + '/releases/download/').test(x.browser_download_url);
  let a = null;
  for (const nombre of nombres) {
    a = assets.find(x => valido(x) && x.name === nombre);
    if (a) break;
  }
  if (!a) return null;
  const digest = typeof a.digest === 'string' && /^sha256:[0-9a-f]{64}$/i.test(a.digest)
    ? a.digest.slice(7).toLowerCase() : '';
  // URL alternativa por la API (otro host): si la descarga directa
  // falla en el PC de Sergio, se reintenta por aquí sin abrir GitHub.
  const urlApi = typeof a.url === 'string'
    && new RegExp('^https://api\\.github\\.com/repos/Canary-OS/' + repo + '/releases/assets/\\d+$').test(a.url)
    ? a.url : '';
  // 1.5.9: manifiesto firmado opcional en la misma Release
  // (manifiesto.json + manifiesto.json.sig, firma Ed25519 con la
  // clave de Sergio fuera de GitHub). Si la clave pública va
  // horneada en la app, main.js lo exige y lo verifica antes de
  // descargar; si aún no hay clave, manda el digest obligatorio.
  const buscarAuxiliar = nombre => {
    const x = assets.find(y => y && y.name === nombre
      && typeof y.browser_download_url === 'string'
      && new RegExp('^https://github\\.com/Canary-OS/' + repo
        + '/releases/download/').test(y.browser_download_url));
    return x ? x.browser_download_url : '';
  };
  return {
    nombre: a.name, url: a.browser_download_url, urlApi,
    tamano: a.size || 0, sha256: digest,
    manifiestoUrl: buscarAuxiliar('manifiesto.json'),
    firmaUrl: buscarAuxiliar('manifiesto.json.sig'),
    plataforma: esLinux ? 'linux' : 'win32',
  };
}
module.exports = {
  URL_ULTIMA_RELEASE, urlUltimaRelease, repoDe, compararVersiones, interpretarRelease, elegirAsset,
  nombreAssetLinux, nombreAssetWindows, nombreAssetWindowsZip,
};
