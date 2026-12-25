// Seguridad 1.5.9: lógica pura (sin Electron) para poder probarla
// con node a secas: rutas internas exactas, permisos web,
// ejecutables peligrosos, antiphishing básico y firma de
// actualizaciones. main.js y preload.js la aplican.
const crypto = require('crypto');

// Páginas internas que reciben el puente window.canary. Nada más.
const PAGINAS_PUENTE = ['interfaz.html', 'panel.html',
  'descargas.html', 'descargas-pagina.html'];

function normalizarRuta(ruta) {
  let r = String(ruta || '');
  try { r = decodeURIComponent(r); } catch {}
  r = r.replace(/\\/g, '/');
  // file:///C:/... -> C:/... ; file:///home/... -> /home/...
  r = r.replace(/^file:\/+/i, '/');
  r = r.replace(/^\/([a-zA-Z]:\/)/, '$1');
  r = r.split(/[?#]/)[0];
  // Resolver . y .. sin tocar el disco.
  const esWindows = /^[a-zA-Z]:\//.test(r);
  const partes = [];
  for (const p of r.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') partes.pop();
    else partes.push(p);
  }
  return (esWindows ? '' : '/') + partes.join('/');
}

// ¿Es esta URL exactamente una página interna de la app?
// dirApp es la carpeta src/ de la app (dentro del asar en
// producción). Un panel.html descargado en otra carpeta NO pasa,
// aunque se llame igual (fallo 5 de la 1.5.8).
function esPaginaInternaExacta(url, dirApp) {
  if (!url || !dirApp) return false;
  if (!/^file:/i.test(String(url))) return false;
  const ruta = normalizarRuta(url);
  const base = normalizarRuta(dirApp);
  const esWindows = /^[a-zA-Z]:\//.test(base);
  const cmp = s => (esWindows ? s.toLowerCase() : s);
  return PAGINAS_PUENTE.some(p => cmp(ruta) === cmp(base + '/' + p));
}

// --- Permisos web: denegar por defecto, preguntar por origen ---
const PERMISOS_PREGUNTABLES = {
  media: 'usar la cámara y/o el micrófono',
  geolocation: 'saber tu ubicación',
  notifications: 'enviarte notificaciones',
  'clipboard-read': 'leer tu portapapeles',
  'clipboard-sanitized-write': 'escribir en tu portapapeles',
  'display-capture': 'grabar tu pantalla',
  midi: 'usar dispositivos MIDI',
  'midiSysex': 'usar dispositivos MIDI (SysEx)',
  pointerLock: 'bloquear el ratón dentro de la página',
  'window-management': 'ver tus pantallas',
  'storage-access': 'acceder a datos de otros sitios',
  'top-level-storage-access': 'acceder a datos de otros sitios',
};
// Sin preguntar y sin conceder nunca a una web.
const PERMISOS_DENEGADOS = ['openExternal', 'fileSystem',
  'serial', 'hid', 'usb', 'bluetooth', 'idle-detection',
  'background-sync', 'payment-handler', 'speaker-selection'];
// Inocuos con gesto del usuario: no preguntar.
const PERMISOS_LIBRES = ['fullscreen'];

function origenDe(url) {
  try {
    const u = new URL(url || '');
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.origin;
  } catch { return ''; }
}
// Decisiones guardadas: { origen: { permiso: true|false } }.
// Devuelve true/false si hay decisión recordada, null si hay
// que preguntar (o denegar si no se puede preguntar).
function decisionGuardada(decisiones, origen, permiso) {
  if (!origen || !decisiones || typeof decisiones !== 'object') return null;
  const porOrigen = decisiones[origen];
  if (!porOrigen || typeof porOrigen !== 'object') return null;
  if (porOrigen[permiso] === true) return true;
  if (porOrigen[permiso] === false) return false;
  return null;
}
function clasificarPermiso(permiso) {
  if (PERMISOS_LIBRES.includes(permiso)) return 'libre';
  if (PERMISOS_DENEGADOS.includes(permiso)) return 'denegado';
  if (Object.prototype.hasOwnProperty.call(PERMISOS_PREGUNTABLES, permiso)) {
    return 'preguntar';
  }
  return 'denegado'; // lo desconocido no se concede
}

// --- Descargas peligrosas ---
const EXTENSIONES_EJECUTABLES = ['exe', 'msi', 'bat', 'cmd', 'com',
  'scr', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta',
  'jar', 'apk', 'dmg', 'pkg', 'deb', 'rpm', 'sh', 'reg', 'lnk',
  'pif', 'gadget', 'msc', 'cpl', 'inf', 'ins', 'isp', 'lib',
  'mde', 'msix', 'appx', 'xaml', 'xbap', 'xap', 'workflow'];
function esEjecutable(nombre) {
  const n = String(nombre || '').trim().toLowerCase();
  // Doble extensión tipo factura.pdf.exe también cuenta (la
  // última manda), y los nombres con espacios al final.
  const m = n.match(/\.([a-z0-9]+)\s*$/);
  return !!m && EXTENSIONES_EJECUTABLES.includes(m[1]);
}

// --- Antiphishing básico local (sin servicios externos) ---
// No sustituye a Safe Browsing: caza los patrones más claros y
// main.js pregunta antes de abrir. Marcas que se suplantan mucho.
const MARCAS = ['paypal', 'microsoft', 'apple', 'google', 'amazon',
  'netflix', 'facebook', 'instagram', 'whatsapp', 'bbva',
  'santander', 'caixabank', 'bankinter', 'correos', 'dhl',
  'steam', 'binance', 'coinbase'];
const DOMINIOS_MARCA = {
  paypal: ['paypal.com', 'paypal.es'], microsoft: ['microsoft.com',
  'live.com', 'office.com', 'outlook.com', 'windows.com'],
  apple: ['apple.com', 'icloud.com'], google: ['google.com',
  'google.es', 'youtube.com', 'gmail.com'],
  amazon: ['amazon.com', 'amazon.es'], netflix: ['netflix.com'],
  facebook: ['facebook.com', 'fb.com'],
  instagram: ['instagram.com'], whatsapp: ['whatsapp.com'],
  bbva: ['bbva.es', 'bbva.com'], santander: ['santander.es',
  'santander.com', 'bancosantander.es'],
  caixabank: ['caixabank.es'], bankinter: ['bankinter.com'],
  correos: ['correos.es'], dhl: ['dhl.com', 'dhl.es'],
  steam: ['steampowered.com', 'steamcommunity.com'],
  binance: ['binance.com'], coinbase: ['coinbase.com'],
};
function dominioRegistrable(host) {
  const partes = String(host || '').toLowerCase().split('.')
    .filter(Boolean);
  if (partes.length <= 2) return partes.join('.');
  // Sufijos compuestos habituales (co.uk, com.es...).
  const compuesto = /^(co|com|org|net|gob|gov|edu)\.[a-z]{2}$/
    .test(partes.slice(-2).join('.'));
  return partes.slice(compuesto ? -3 : -2).join('.');
}
// Devuelve '' si no huele mal, o el motivo en español.
function motivoSospechoso(url) {
  let u;
  try { u = new URL(url || ''); } catch { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  const host = u.hostname.toLowerCase();
  if (!host) return '';
  if (host.startsWith('xn--') || host.includes('.xn--')) {
    return 'El nombre del sitio usa caracteres especiales que '
      + 'imitan a otro sitio conocido (punycode).';
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)
      && /(login|signin|cuenta|banco|verifica|seguridad|password)/i
        .test(u.pathname + u.search)) {
    return 'Te pide datos de acceso desde una dirección IP, '
      + 'sin nombre de sitio. Los bancos y servicios serios '
      + 'no hacen eso.';
  }
  const registrable = dominioRegistrable(host);
  const subdominios = host.slice(0,
    Math.max(0, host.length - registrable.length - 1));
  for (const marca of MARCAS) {
    const legitimos = DOMINIOS_MARCA[marca] || [];
    if (legitimos.includes(registrable)) continue;
    const enSubdominio = subdominios.split(/[.-]/).includes(marca);
    const enRegistrable = registrable.split(/[.-]/).includes(marca)
      || registrable.replace(/[^a-z]/g, '').includes(marca + 'seguro')
      || registrable.replace(/[^a-z]/g, '').includes(marca + 'login')
      || registrable.replace(/[^a-z]/g, '').includes('login' + marca)
      || registrable.replace(/[^a-z]/g, '').includes(marca + 'verifica');
    if (enSubdominio || enRegistrable) {
      return 'El sitio menciona «' + marca + '» en su dirección '
        + 'pero no es el sitio oficial de ' + marca + '. '
        + 'Puede ser una imitación para robarte la contraseña.';
    }
  }
  return '';
}

// --- Actualizaciones: digest obligatorio y firma Ed25519 ---
function digestValido(digest) {
  return typeof digest === 'string'
    && /^sha256:[0-9a-f]{64}$/i.test(digest);
}
// Verifica la firma (base64) de los bytes del manifiesto con la
// clave pública PEM de Sergio. Sin clave o firma mala: false.
function verificarFirmaManifiesto(bytes, firmaBase64, clavePublicaPem) {
  try {
    if (!bytes || !firmaBase64 || !clavePublicaPem) return false;
    const clave = crypto.createPublicKey(clavePublicaPem);
    if (clave.asymmetricKeyType !== 'ed25519') return false;
    return crypto.verify(null, Buffer.from(bytes),
      clave, Buffer.from(String(firmaBase64).trim(), 'base64'));
  } catch { return false; }
}
// El manifiesto firmado debe coincidir con el asset elegido.
function manifiestoCoincide(manifiesto, versionNueva, asset) {
  if (!manifiesto || typeof manifiesto !== 'object' || !asset) {
    return false;
  }
  return String(manifiesto.version || '') === String(versionNueva)
    && manifiesto.asset === asset.nombre
    && typeof manifiesto.sha256 === 'string'
    && manifiesto.sha256.toLowerCase() === String(asset.sha256 || '')
    && Number(manifiesto.tamano) === Number(asset.tamano);
}

module.exports = {
  PAGINAS_PUENTE, normalizarRuta, esPaginaInternaExacta,
  PERMISOS_PREGUNTABLES, PERMISOS_DENEGADOS, PERMISOS_LIBRES,
  origenDe, decisionGuardada, clasificarPermiso,
  EXTENSIONES_EJECUTABLES, esEjecutable,
  dominioRegistrable, motivoSospechoso,
  digestValido, verificarFirmaManifiesto, manifiestoCoincide,
};
