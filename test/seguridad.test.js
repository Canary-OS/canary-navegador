// Tests 1.6.0 sin GUI: node test/seguridad.test.js
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const seg = require('../src/seguridad');
const act = require('../src/actualizacion');
const { agenteCanary } = require('../src/agente');

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// --- Puente: solo rutas exactas de la app ---
const dirWin = 'C:\\Users\\Sergio\\AppData\\Local\\CanaryNavegador-1.6.0\\resources\\app.asar\\src';
ok(seg.esPaginaInternaExacta(
  'file:///C:/Users/Sergio/AppData/Local/CanaryNavegador-1.6.0/resources/app.asar/src/panel.html',
  dirWin), 'panel propio Windows');
ok(!seg.esPaginaInternaExacta(
  'file:///C:/Users/Sergio/Downloads/panel.html', dirWin),
  'panel.html descargado NO pasa');
ok(!seg.esPaginaInternaExacta(
  'file:///C:/Users/Sergio/Downloads/resources/app.asar/src/panel.html',
  dirWin), 'imitación de ruta NO pasa');
ok(!seg.esPaginaInternaExacta('https://ejemplo.com/panel.html', dirWin),
  'web NO pasa');
ok(seg.esPaginaInternaExacta(
  'file:///home/sergio/app/src/interfaz.html', '/home/sergio/app/src'),
  'interfaz propia Linux');
ok(!seg.esPaginaInternaExacta(
  'file:///home/sergio/app/src/../src/panel.html', '/otra/carpeta'),
  'traversal NO pasa');
ok(seg.esPaginaInternaExacta(
  'file:///home/sergio/app/src/descargas-pagina.html?x=1',
  '/home/sergio/app/src'), 'descargas-pagina con query');

// El preload duplica la lógica: vigilar que siga exacta.
const preload = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
ok(preload.includes('--canary-src='), 'preload exige dirApp');
ok(!/\(interfaz\|panel/.test(preload), 'preload sin regex por nombre');

// --- Permisos: denegar por defecto ---
ok(seg.clasificarPermiso('media') === 'preguntar', 'media pregunta');
ok(seg.clasificarPermiso('geolocation') === 'preguntar', 'ubicación pregunta');
ok(seg.clasificarPermiso('notifications') === 'preguntar', 'notificaciones pregunta');
ok(seg.clasificarPermiso('clipboard-read') === 'preguntar', 'portapapeles pregunta');
ok(seg.clasificarPermiso('display-capture') === 'preguntar', 'pantalla pregunta');
ok(seg.clasificarPermiso('openExternal') === 'denegado', 'openExternal denegado');
ok(seg.clasificarPermiso('usb') === 'denegado', 'usb denegado');
ok(seg.clasificarPermiso('inventado') === 'denegado', 'desconocido denegado');
ok(seg.clasificarPermiso('fullscreen') === 'libre', 'fullscreen libre');
ok(seg.origenDe('https://ejemplo.com/ruta?x=1') === 'https://ejemplo.com',
  'origen https');
ok(seg.origenDe('file:///C:/panel.html') === '', 'file sin origen');
const decisiones = { 'https://ejemplo.com': { media: true, geolocation: false } };
ok(seg.decisionGuardada(decisiones, 'https://ejemplo.com', 'media') === true,
  'decisión permitir recordada');
ok(seg.decisionGuardada(decisiones, 'https://ejemplo.com', 'geolocation') === false,
  'decisión bloquear recordada');
ok(seg.decisionGuardada(decisiones, 'https://otro.com', 'media') === null,
  'sin decisión: preguntar');

// --- Ejecutables ---
for (const nombre of ['programa.exe', 'instalar.MSI', 'factura.pdf.exe',
  'script.ps1', 'app.apk', 'x.bat ', 'a.scr']) {
  ok(seg.esEjecutable(nombre), 'ejecutable: ' + nombre);
}
for (const nombre of ['foto.png', 'documento.pdf', 'video.mp4',
  'exe', 'archivo.zip']) {
  ok(!seg.esEjecutable(nombre), 'no ejecutable: ' + nombre);
}

// --- Antiphishing básico ---
ok(seg.motivoSospechoso('https://paypal.com/login') === '', 'paypal oficial');
ok(seg.motivoSospechoso('https://www.paypal.es/') === '', 'paypal.es oficial');
ok(seg.motivoSospechoso('https://paypal.seguro-login.com/') !== '',
  'paypal en subdominio ajeno');
ok(seg.motivoSospechoso('https://login-microsoft.com/') !== '',
  'login-microsoft imitación');
ok(seg.motivoSospechoso('https://microsoft.com/es-es') === '',
  'microsoft oficial');
ok(seg.motivoSospechoso('https://xn--pypal-4ve.com/') !== '', 'punycode');
ok(seg.motivoSospechoso('http://192.168.1.5/login') !== '', 'IP con login');
ok(seg.motivoSospechoso('https://es.wikipedia.org/wiki/Canario') === '',
  'wikipedia normal');
ok(seg.motivoSospechoso('https://www.google.com/search?q=paypal') === '',
  'buscar paypal no es phishing');
ok(seg.dominioRegistrable('www.banco.co.uk') === 'banco.co.uk',
  'dominio compuesto');

// --- Actualizaciones: digest obligatorio ---
const release = (digest) => ({
  tag_name: 'v1.5.9',
  html_url: 'https://github.com/Canary-OS/canary-navegador/releases/tag/v1.5.9',
  assets: [{
    name: 'CanaryNavegador-Instalar-1.5.9.exe',
    browser_download_url: 'https://github.com/Canary-OS/canary-navegador/releases/download/v1.5.9/CanaryNavegador-Instalar-1.5.9.exe',
    url: 'https://api.github.com/repos/Canary-OS/canary-navegador/releases/assets/1',
    size: 123456,
    digest,
  }, {
    name: 'manifiesto.json',
    browser_download_url: 'https://github.com/Canary-OS/canary-navegador/releases/download/v1.5.9/manifiesto.json',
  }, {
    name: 'manifiesto.json.sig',
    browser_download_url: 'https://github.com/Canary-OS/canary-navegador/releases/download/v1.5.9/manifiesto.json.sig',
  }],
});
const conDigest = act.interpretarRelease(
  release('sha256:' + 'a'.repeat(64)), '1.5.8', 'win32');
ok(conDigest.estado === 'nueva' && conDigest.asset
  && conDigest.asset.sha256 === 'a'.repeat(64), 'con digest: nueva');
ok(conDigest.asset.manifiestoUrl.endsWith('manifiesto.json')
  && conDigest.asset.firmaUrl.endsWith('manifiesto.json.sig'),
  'manifiesto y firma localizados');
const sinDigest = act.interpretarRelease(release(undefined), '1.5.8', 'win32');
ok(sinDigest.estado === 'error' && !sinDigest.asset,
  'sin digest: NO se ofrece descarga');
const digestMalo = act.interpretarRelease(release('md5:abc'), '1.5.8', 'win32');
ok(digestMalo.estado === 'error' && !digestMalo.asset,
  'digest inválido: NO se ofrece descarga');
ok(seg.digestValido('sha256:' + '0'.repeat(64)), 'digestValido ok');
ok(!seg.digestValido(''), 'digestValido vacío no');

// --- Firma Ed25519 del manifiesto (clave efímera de test) ---
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' });
const manifiesto = {
  version: '1.5.9', asset: 'CanaryNavegador-Instalar-1.5.9.exe',
  sha256: 'a'.repeat(64), tamano: 123456,
};
const bytes = Buffer.from(JSON.stringify(manifiesto));
const firma = crypto.sign(null, bytes, privateKey).toString('base64');
ok(seg.verificarFirmaManifiesto(bytes, firma, pem), 'firma válida');
ok(!seg.verificarFirmaManifiesto(
  Buffer.from('{"version":"9.9.9"}'), firma, pem), 'firma de otro manifiesto no');
ok(!seg.verificarFirmaManifiesto(bytes, firma, ''), 'sin clave no');
ok(!seg.verificarFirmaManifiesto(bytes, 'basura', pem), 'firma basura no');
ok(seg.manifiestoCoincide(manifiesto, '1.5.9', conDigest.asset),
  'manifiesto coincide con asset');
ok(!seg.manifiestoCoincide({ ...manifiesto, sha256: 'b'.repeat(64) },
  '1.5.9', conDigest.asset), 'sha distinto no coincide');
ok(!seg.manifiestoCoincide(manifiesto, '1.6.0', conDigest.asset),
  'versión distinta no coincide');

// --- User-Agent sin versión (menos perfilado) ---
const ua = agenteCanary('156.0.0.0', 'win32', '1.5.9');
ok(ua.includes('canary-navegador Chrome/156'), 'UA con token y Chrome actual');
ok(!ua.includes('1.5.9'), 'UA sin versión de Canary');
ok(!ua.includes('Electron'), 'UA sin Electron');

// --- Regresión 1.5.10: pantalla blanca en Windows real ---
// La 1.5.9 apagó GrantFileProtocolExtraPrivileges sirviendo las
// páginas internas con file:// desde dentro de app.asar: en la
// app empaquetada eso da ERR_FILE_NOT_FOUND y la ventana queda
// en blanco (foto de Sergio, 2026-12-25). Mientras las páginas
// internas vayan por file://, ese fuse debe quedar encendido;
// solo podrá apagarse migrando a un protocolo propio.
const fuses = fs.readFileSync(path.join(__dirname, '..',
  'herramientas', 'endurecer-fuses.js'), 'utf8');
ok(!/GrantFileProtocolExtraPrivileges\]\s*:\s*false/.test(fuses),
  'GrantFileProtocolExtraPrivileges NO apagado (file:// en asar)');
ok(/GrantFileProtocolExtraPrivileges\]\s*:\s*true/.test(fuses),
  'GrantFileProtocolExtraPrivileges encendido explícito');
// El resto del endurecimiento se mantiene.
ok(/RunAsNode\]\s*:\s*false/.test(fuses), 'RunAsNode apagado');
ok(/OnlyLoadAppFromAsar\]\s*:\s*true/.test(fuses),
  'OnlyLoadAppFromAsar encendido');
ok(/EnableCookieEncryption\]\s*:\s*true/.test(fuses),
  'EnableCookieEncryption encendido');
// La ruta de la app viaja codificada: un nombre de usuario de
// Windows con espacios no debe partir el argumento ni dejar
// la interfaz sin puente.
const mainTxt = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
ok(mainTxt.includes("'--canary-src=' + encodeURIComponent(__dirname)"),
  'canary-src codificado en main');
ok(preload.includes('decodeURIComponent'),
  'canary-src decodificado en preload');

// --- Versión coherente 1.6.0 ---
const pkg = JSON.parse(fs.readFileSync(
  path.join(__dirname, '..', 'package.json'), 'utf8'));
ok(pkg.version === '1.6.0', 'package.json 1.6.0');
ok(pkg.devDependencies.electron === '45.8.2', 'Electron fijado 45.8.2');
const main = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
ok(main.includes("? '1.0.8' : '1.6.0'"), 'VERSION Windows 1.6.0');
ok(main.includes("spawn(bat, ['/S']"), 'actualizador usa /S');
ok(!main.includes("bat + '\" /AUTO'") || main.includes("esExe"),
  '/AUTO solo para .bat heredado');
ok(main.includes('setPermissionRequestHandler'), 'handler de permisos');
ok(main.includes('ventanaInterna'), 'validación IPC');
const nsi = fs.readFileSync(path.join(__dirname, '..',
  'instalador', 'canary-navegador.nsi'), 'utf8');
ok(nsi.includes('Uninstall\\CanaryNavegador'), 'NSIS escribe desinstalación');
ok(nsi.includes('1.6.0'), 'NSIS 1.6.0');

console.log('OK: ' + n + ' pruebas de seguridad 1.6.0');
