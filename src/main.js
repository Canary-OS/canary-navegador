// Canary Navegador para Windows.
// Pestañas (separables en ventanas independientes), barra de
// dirección/búsqueda, favoritos, historial con borrado, descargas
// con panel estilo Edge, modo incógnito real (sesión en memoria,
// sin historial), configuración y bloqueador de anuncios propio.
const { app, BrowserWindow, WebContentsView, Menu, clipboard, desktopCapturer, dialog, ipcMain, powerMonitor, safeStorage, screen, session, shell, webContents } = require('electron');
const fs = require('fs');
// Linux 1.0.3: Electron parchea fs para tratar cualquier ruta
// .asar como carpeta virtual: statSync('app.asar').size da 0 y
// copyFileSync da ENOENT, así que el actualizador Linux rechazaba
// TODOS los paquetes con «no trae un app.asar válido» (foto de
// Sergio 23-12-2026, paquete 1.0.2 correcto). original-fs es el
// fs real sin parche; fuera de Electron (tests) se usa fs normal.
let fsReal = fs;
try { fsReal = require('original-fs'); } catch {}
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const path = require('path');
const { normalizar } = require('./normalizar');
const { esAnuncio, SCRIPT_PAGINA } = require('./bloqueador');
const { urlUltimaRelease, interpretarRelease, compararVersiones } = require('./actualizacion');
const { descomprimirZip } = require('./descomprimir');
const { pathToFileURL } = require('url');
const { nombreDesdeUrl, nombreUnico, estadoVisualDescarga, descargasParaGuardar, resolverCarpetaDescargas } = require('./descargas');
const { segundosGuardados, formatearUso, crearContadorActivo } = require('./uso');
const { agenteCanary } = require('./agente');
const { MARCA_LIMPIEZA_YOUTUBE, esDominioLimpieza, origenesLimpieza, debeLimpiarYoutube } = require('./limpieza-youtube');
const { altoBarraEfectivo, enPantallaCompleta, cursorEnBordeSuperior, cursorFueraDeBarra, accionTecla } = require('./pantalla-completa'); // canary-navegador-091
const { posicionMenuContextual } = require('./menu-contextual'); // 1.0.8: menu donde se pulsa
const { esPaginaInternaExacta, PERMISOS_PREGUNTABLES, origenDe,
  decisionGuardada, clasificarPermiso, esEjecutable,
  motivoSospechoso, verificarFirmaManifiesto,
  manifiestoCoincide } = require('./seguridad'); // 1.5.9

const VERSION = process.platform === 'linux' ? '1.0.8' : '1.6.0'; // Windows 1.6.0 (antes 1.5.10): arreglo pantalla blanca 1.5.9 (fuse file://)

// Linux 1.0.5 (24-12-2026): bucle al instalar la 1.0.4. Causa
// probada con Electron empaquetado real: el binario instalado
// (/opt/canary-navegador/CanaryNavegador) SIEMPRE carga
// resources/app.asar del sistema e ignora cualquier otro app.asar
// pasado como argumento. El instalador descargaba la 1.0.4 en
// ~/.local/.../actualizado y «reiniciaba» pasándole esa ruta,
// pero arrancaba otra vez el código del sistema (1.0.3), que
// volvía a ofrecer/descargar la 1.0.4: bucle sin fin. Lo mismo
// hacía el lanzador del sistema.
// Arreglo de raíz: al arrancar, si hay un app.asar actualizado
// más nuevo que el del sistema, se carga SU main.js desde aquí
// (require dentro del asar sí funciona) y este código se detiene.
// La marca de entorno evita recursión y avisa a la limpieza de
// que el actualizado está en uso aunque app.getAppPath() siga
// apuntando al asar del sistema.
if (process.platform === 'linux'
    && !process.env.CANARY_ACTUALIZADO_CARGADO) {
  try {
    const dirAct = path.join(require('os').homedir(), '.local',
      'share', 'canary-navegador', 'actualizado');
    const marcaAct = JSON.parse(fsReal.readFileSync(
      path.join(dirAct, 'version.json'), 'utf8'));
    const asarAct = path.join(dirAct, 'app.asar');
    if (marcaAct.repo === 'canaryos-navegador-linux'
        && compararVersiones(marcaAct.version, VERSION) > 0
        && fsReal.existsSync(asarAct)
        && fsReal.statSync(asarAct).size >= 100000) {
      process.env.CANARY_ACTUALIZADO_CARGADO = String(marcaAct.version);
      require(path.join(asarAct, 'src', 'main.js'));
      return; // manda el código actualizado, no este
    }
  } catch (e) {
    // Actualizado ilegible/roto: se sigue con el del sistema y se
    // aparta la marca para no repetir el intento en cada arranque
    // ni volver a ofrecer esa misma versión en bucle.
    try {
      const dirAct = path.join(require('os').homedir(), '.local',
        'share', 'canary-navegador', 'actualizado');
      fsReal.renameSync(path.join(dirAct, 'version.json'),
        path.join(dirAct, 'version.json.roto'));
    } catch {}
    delete process.env.CANARY_ACTUALIZADO_CARGADO;
  }
}
// canary-cpu-089: CanaryOS en PC viejos/VM de 2 nucleos de Sergio:
// Google/YouTube casi 100% CPU con 1,5 nucleos. Multihilo 2-4
// (rasterizado y descargas paralelas) y recorte de procesos y
// servicios: menos renderers, sin aislamiento por sitio (cada
// proceso extra quema CPU), caches acotadas, VAAPI si hay GPU.
if (process.platform === 'linux') {
  const sw = (k, v) => app.commandLine.appendSwitch(k, v);
  const nucleos = Math.max(2, Math.min(4, require('os').cpus().length || 2));
  sw('num-raster-threads', String(nucleos));
  sw('renderer-process-limit', String(nucleos));
  // canary-render-089: en VM sin GPU (QEMU std VGA, Sergio) el
  // proceso GPU muere al inicializar y la ventana maximizada se
  // queda gris vacia. Sin nodo de render /dev/dri/renderD* no hay
  // VAAPI ni rasterizado GPU que valga: render por software
  // (SwiftShader) y aceleracion hardware fuera. Con GPU real se
  // mantiene VAAPI + CanvasOopRasterization.
  let hayGpu = false;
  try {
    // canary-render3-089: en QEMU (std VGA/bochs) SI hay
    // /dev/dri/renderD128, asi que se creia GPU real, no se
    // desactivaba la aceleracion y el proceso GPU moria:
    // barra pintada, contenido oscuro vacio y sin pestana.
    // GPU de verdad solo Intel/AMD/NVIDIA por vendor PCI;
    // bochs (0x1234), virtio (0x1af4) y qxl no cuentan.
    hayGpu = fs.readdirSync('/sys/class/drm')
      .filter(n => /^card\d+$/.test(n))
      .some(n => {
        try {
          const v = fs.readFileSync(
            '/sys/class/drm/' + n + '/device/vendor', 'utf8').trim();
          return ['0x8086', '0x1002', '0x10de'].includes(v);
        } catch { return false; }
      });
  } catch {}
  if (hayGpu) {
    sw('enable-features', 'VaapiVideoDecoder,VaapiVideoEncoder,CanvasOopRasterization,ParallelDownloading');
  } else {
    // canary-render2-089: SOLO disableHardwareAcceleration.
    // disable-gpu-compositing + use-angle swiftshader dejaban la
    // barra pintada pero la vista web (inicio) oscura vacia y sin
    // pestana en QEMU: la composicion por software no repintaba
    // la WebContentsView hija. Sin esos interruptores Chromium
    // compone por software el solo y pinta (como en la 0.8.7).
    app.disableHardwareAcceleration();
    sw('enable-features', 'ParallelDownloading');
  }
  sw('disable-features', 'Translate,MediaRouter,OptimizationHints,AutofillServerCommunication,InterestFeedContentSuggestions,IsolateOrigins,site-per-process');
  sw('disable-site-isolation-trials');
  sw('process-per-site');
  sw('autoplay-policy', 'document-user-activation-required');
  sw('disk-cache-size', '52428800');
  sw('media-cache-size', '52428800');
  sw('disable-component-update');
  sw('disable-domain-reliability');
  sw('no-pings');
  sw('disable-speech-api');
  sw('disable-print-preview');
}
const INICIO = pathToFileURL(path.join(__dirname, 'inicio.html')).href;
const INICIO_INCOGNITO = pathToFileURL(path.join(__dirname, 'incognito.html')).href;
// En Windows Chromium devuelve file:///C:/... (3 barras) y antes
// INICIO era file://C:/... (2): nunca coincidían y la barra de
// dirección enseñaba la ruta file://.../inicio.html (foto Sergio).
// Comparación robusta: cualquier página interna propia cuenta.
function esInicio(url) {
  if (!url) return false;
  let u = String(url);
  try { u = decodeURIComponent(u); } catch {}
  u = u.replace(/\\/g, '/').replace(/^file:\/+/i, 'file:///');
  return u === INICIO || u === INICIO_INCOGNITO
    || /\/src\/(inicio|incognito)\.html([?#].*)?$/i.test(u);
}
function safeHost(url) {
  try { return new URL(url || '').hostname; } catch { return ''; }
}
function esPaginaInterna(url) {
  return esInicio(url) || /\/src\/descargas-pagina\.html([?#].*)?$/i.test(String(url || ''));
}
function inicioDe(v) { return v && v.incognito ? INICIO_INCOGNITO : INICIO; }
const ALTO_BARRA = 92;
let ventanas = new Set();
// Linux 1.0.7 (24-12-2026): el acceso Canary Web del escritorio
// lanzaba «canary-navegador https://Canary-OS.github.io/...»
// pero nadie leia process.argv: abria en inicio y la URL se
// perdia (foto de Sergio). Ahora el primer argumento que sea
// direccion (http/https/file o dominio) es la pagina inicial, y
// con instancia unica, si ya esta abierto, la URL entra como
// pestana nueva en la ventana existente en vez de abrir otra.
function urlDesdeArgv(argv) {
  for (const a of (argv || []).slice(1)) {
    const t = String(a || '').trim();
    if (!t || t.startsWith('-')) continue;
    if (/\.asar$/i.test(t)) continue;
    if (/^(https?|file):/i.test(t)) return t;
    const u = normalizar(t, '', 'google');
    if (u && !u.includes('/search?q=')) return u;
  }
  return null;
}
const URL_ARRANQUE = urlDesdeArgv(process.argv);
const ES_INSTANCIA_PRINCIPAL = app.requestSingleInstanceLock();
if (!ES_INSTANCIA_PRINCIPAL) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const url = urlDesdeArgv(argv);
    const v = [...ventanas].find(x => !x.incognito) || [...ventanas][0];
    if (v) {
      if (v.win.isMinimized()) v.win.restore();
      v.win.focus();
      if (url) nuevaPestana(v, url);
    } else if (app.isReady()) {
      crearVentana(url || INICIO);
    }
  });
}
let siguienteId = 1;
let siguienteIdDescarga = 1;
let sesionIncognito = null; // en memoria: sin «persist:» no toca disco
let favoritos = [];
let historial = [];
let descargas = [];
let config = { buscador: 'google', bloqueador: true, carpetaDescargas: '', preguntarDondeGuardar: false, ocultarBotonDescargas: false, actualizacionesAutomaticas: true, tema: 'claro' };
let guardarComoPendientes = []; // {url, ruta} elegidos con clic derecho
let anunciosBloqueados = 0;
let actualizacion = { estado: 'sin-comprobar', mensaje: '' };
let usoContador = crearContadorActivo(0); // 1.5.1: solo uso activo
let sistemaBloqueado = false;

function rutaDatos(nombre) { return path.join(app.getPath('userData'), nombre); }
function cargar(nombre, defecto) {
  try { return JSON.parse(fs.readFileSync(rutaDatos(nombre), 'utf8')); }
  catch { return defecto; }
}
function guardar(nombre, datos) {
  try { fs.writeFileSync(rutaDatos(nombre), JSON.stringify(datos)); } catch {}
}
function guardarDescargas() { guardarPrivado('descargas.json', descargasParaGuardar(descargas)); }
// 1.5.9 (fallo 8): historial, favoritos y descargas se guardan
// cifrados con safeStorage (DPAPI en Windows). Migración: si
// existe el .json en claro de versiones anteriores se lee, se
// reescribe cifrado (.json.enc) y se borra el claro. Si
// safeStorage no está disponible se sigue en claro para no
// perder datos, y queda anotado en el registro de actualización.
function cifradoDisponible() {
  try { return !!(safeStorage && safeStorage.isEncryptionAvailable()); }
  catch { return false; }
}
function guardarPrivado(nombre, datos) {
  try {
    if (cifradoDisponible()) {
      const cifrado = safeStorage.encryptString(JSON.stringify(datos));
      fs.writeFileSync(rutaDatos(nombre + '.enc'), cifrado);
      try { fs.rmSync(rutaDatos(nombre), { force: true }); } catch {}
      return;
    }
  } catch {}
  guardar(nombre, datos);
}
function cargarPrivado(nombre, defecto) {
  try {
    const rutaEnc = rutaDatos(nombre + '.enc');
    if (fs.existsSync(rutaEnc) && cifradoDisponible()) {
      return JSON.parse(safeStorage.decryptString(fs.readFileSync(rutaEnc)));
    }
  } catch {}
  const claro = cargar(nombre, null);
  if (claro !== null && claro !== undefined) {
    // Migrar el claro heredado a cifrado en cuanto se lee.
    if (cifradoDisponible()) guardarPrivado(nombre, claro);
    return claro;
  }
  return defecto;
}
// Contador de horas de uso (1.4.9; 1.5.1 solo activo; 1.0.8/
// 1.5.5 revision Sergio: pasaba lento). Cuenta con una ventana
// visible y sin minimizar aunque el foco este en otro programa
// (segunda pantalla, WhatsApp delante un rato): exigir foco
// pausaba de mas. Minimizado, oculto o sistema bloqueado no suma.
function navegadorEnUso() {
  if (sistemaBloqueado) return false;
  for (const v of ventanas) {
    try {
      if (!v.win.isDestroyed()
        && v.win.isVisible() && !v.win.isMinimized()) return true;
    } catch {}
  }
  return false;
}
function marcarUso() { usoContador.marcar(navegadorEnUso()); }
function segundosUso() { return usoContador.segundos(); }
function guardarUso() {
  guardar('uso.json', { segundosTotales: segundosUso(), actualizado: Date.now() });
}

// 1.4.7: recordar si la ventana estaba maximizada / pantalla
// completa (y su tamano normal) al cerrar, para abrir igual de
// grande (fallo reportado por Sergio: cerraba, abria y no se
// hacia grande). Solo ventana normal; incognito no guarda nada.
function estadoVentanaGuardado() {
  const e = cargar('ventana.json', null);
  if (!e || typeof e !== 'object') return null;
  const b = e.limites || {};
  const limites = ['x', 'y', 'width', 'height'].every(k => Number.isFinite(b[k]))
    && b.width >= 640 && b.height >= 420 ? b : null;
  return { limites, maximizada: !!e.maximizada, pantallaCompleta: !!e.pantallaCompleta };
}
function guardarEstadoVentana(win) {
  try {
    if (win.isDestroyed()) return;
    guardar('ventana.json', {
      limites: win.getNormalBounds(),
      maximizada: win.isMaximized(),
      pantallaCompleta: win.isFullScreen(),
    });
  } catch {}
}
function activa(v) { return v.pestanas.find(p => p.id === v.activaId) || null; }
function duenaDe(p) { for (const v of ventanas) if (v.pestanas.includes(p)) return v; return null; }
function ventanaDe(sender) {
  for (const v of ventanas) if (v.win.webContents === sender) return v;
  return null;
}

// Carpeta Descargas real del sistema (0.9.5): en Linux manda XDG
// (~/.config/user-dirs.dirs), no solo app.getPath('downloads'), que
// sin XDG configurado puede no ser la Descargas de Sergio.
function carpetaDescargasXdg() {
  if (process.platform !== 'linux') return '';
  try {
    const texto = fs.readFileSync(
      path.join(app.getPath('home'), '.config', 'user-dirs.dirs'), 'utf8');
    const m = texto.match(/^XDG_DOWNLOAD_DIR="?([^"\n]+)"?/m);
    if (!m) return '';
    const ruta = m[1].replace(/^\$HOME(?=\/|$)/, app.getPath('home'));
    return ruta && ruta !== app.getPath('home') ? ruta : '';
  } catch { return ''; }
}
function carpetaDescargasInfo() {
  const base = {
    descargasSistema: (() => { try { return app.getPath('downloads'); } catch { return ''; } })(),
    xdgDescargas: carpetaDescargasXdg(),
    home: app.getPath('home'),
    plataforma: process.platform,
    existe: r => fs.existsSync(r),
  };
  let info = resolverCarpetaDescargas({ ...base, elegida: config.carpetaDescargas });
  try {
    // Que exista de verdad: si no, descargar/abrir fallaba en silencio.
    fs.mkdirSync(info.ruta, { recursive: true });
  } catch {
    if (info.personalizada) {
      info = resolverCarpetaDescargas({ ...base, elegida: '' });
      try { fs.mkdirSync(info.ruta, { recursive: true }); } catch {}
    }
  }
  return info;
}
function carpetaDescargas() { return carpetaDescargasInfo().ruta; }

// Abrir archivo/carpeta de verdad (0.9.5): shell.openPath en Linux
// devuelve error si no hay asociación y antes nadie lo miraba, así
// que «Abrir carpeta» no hacía nada. Ahora: crear la carpeta si es
// la de descargas, openPath y, si falla, xdg-open / gio open.
function abrirConComando(comando, args) {
  return new Promise(ok => {
    let hecho = false;
    const fin = v => { if (!hecho) { hecho = true; ok(v); } };
    try {
      const hijo = spawn(comando, args, { detached: true, stdio: 'ignore' });
      hijo.on('error', () => fin(false));
      hijo.on('exit', codigo => fin(codigo === 0));
      // xdg-open puede quedarse esperando al gestor de archivos:
      // si sigue vivo a los 4 s, es que lo abrió.
      setTimeout(() => { try { hijo.unref(); } catch {} fin(true); }, 4000);
    } catch { fin(false); }
  });
}
async function abrirRuta(ruta, esCarpeta) {
  if (!ruta) return false;
  if (esCarpeta) { try { fs.mkdirSync(ruta, { recursive: true }); } catch {} }
  // 0.9.6 Sergio: la carpeta de descargas seguia sin abrir.
  // shell.openPath en Linux puede devolver '' (sin error) aunque
  // no haya abierto nada si inode/directory no tiene gestor
  // asignado. En CanaryOS el gestor es Thunar: lanzarlo directo
  // primero, y xdg-open/gio despues. openPath solo en Windows.
  if (process.platform === 'linux') {
    const comandos = esCarpeta
      ? [['thunar', [ruta]], ['xdg-open', [ruta]], ['gio', ['open', ruta]]]
      : [['xdg-open', [ruta]], ['gio', ['open', ruta]]];
    for (const [comando, args] of comandos) {
      if (await abrirConComando(comando, args)) return true;
    }
    avisar('No se pudo abrir: ' + ruta);
    return false;
  }
  let error = '';
  try { error = await shell.openPath(ruta); } catch (e) { error = detalleError(e); }
  if (!error) return true;
  avisar('No se pudo abrir: ' + ruta);
  return false;
}

// «Guardar imagen/enlace/archivo como…»: Sergio elige dónde y con qué
// nombre; luego se descarga a esa ruta exacta.
async function guardarComo(wc, url, nombreSugerido) {
  if (!url) return;
  const duena = BrowserWindow.getFocusedWindow();
  const nombre = nombreSugerido || nombreDesdeUrl(url);
  const opciones = {
    title: 'Guardar como',
    defaultPath: nombreUnico(carpetaDescargas(), nombre, p => fs.existsSync(p)),
    buttonLabel: 'Guardar',
  };
  const r = duena ? await dialog.showSaveDialog(duena, opciones)
    : await dialog.showSaveDialog(opciones);
  if (r.canceled || !r.filePath) return;
  guardarComoPendientes.push({ url, ruta: r.filePath, fecha: Date.now() });
  wc.downloadURL(url);
}

// Menú de clic derecho como Chrome/Edge. Antes no había: el clic
// derecho no hacía nada (fallo reportado por Sergio).
function menuContextual(p, params, desdeVista) {
  const wc = p.view.webContents;
  const plantilla = [];
  if (params.linkURL) {
    plantilla.push(
      { label: 'Abrir enlace en una pestaña nueva', click: () => { const d = duenaDe(p); if (d) nuevaPestana(d, params.linkURL); } },
      { label: 'Guardar enlace como…', click: () => guardarComo(wc, params.linkURL) },
      { label: 'Copiar dirección del enlace', click: () => clipboard.writeText(params.linkURL) },
      { label: 'Abrir enlace en una ventana de incógnito', click: () => crearVentana(params.linkURL, null, true) },
      { type: 'separator' },
    );
  }
  if (params.mediaType === 'image' && params.srcURL) {
    plantilla.push(
      { label: 'Guardar imagen como…', click: () => guardarComo(wc, params.srcURL, nombreDesdeUrl(params.srcURL, 'imagen.png')) },
      { label: 'Abrir imagen en una pestaña nueva', click: () => { const d = duenaDe(p); if (d) nuevaPestana(d, params.srcURL); } },
      { label: 'Copiar dirección de la imagen', click: () => clipboard.writeText(params.srcURL) },
      { type: 'separator' },
    );
  } else if ((params.mediaType === 'video' || params.mediaType === 'audio') && params.srcURL) {
    plantilla.push(
      { label: params.mediaType === 'video' ? 'Guardar vídeo como…' : 'Guardar audio como…',
        click: () => guardarComo(wc, params.srcURL) },
      { type: 'separator' },
    );
  }
  if (params.isEditable) {
    plantilla.push(
      { label: 'Cortar', role: 'cut', enabled: !!params.editFlags.canCut },
      { label: 'Copiar', role: 'copy', enabled: !!params.editFlags.canCopy },
      { label: 'Pegar', role: 'paste', enabled: !!params.editFlags.canPaste },
      { label: 'Seleccionar todo', role: 'selectAll' },
      { type: 'separator' },
    );
  } else if (params.selectionText) {
    plantilla.push(
      { label: 'Copiar', role: 'copy' },
      { label: 'Buscar «' + params.selectionText.slice(0, 30) + '»',
        click: () => { const d = duenaDe(p); if (d) nuevaPestana(d, params.selectionText); } },
      { type: 'separator' },
    );
  }
  plantilla.push(
    { label: 'Atrás', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
    { label: 'Adelante', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
    { label: 'Recargar', click: () => wc.reload() },
    { type: 'separator' },
    { label: 'Guardar página como…', click: () => guardarComo(wc, wc.getURL(),
        nombreDesdeUrl(wc.getURL(), 'pagina.html')) },
    { label: 'Nueva ventana de incógnito', click: () => crearVentana(null, null, true) },
  );
  const duena = duenaDe(p);
  // 1.0.8: params viene relativo a la vista web; popup espera
  // coordenadas de ventana. Sin sumar la barra el menu salia
  // 92 px arriba y soltar el boton activaba la opcion de abajo.
  const pos = posicionMenuContextual(params,
    duena ? altoBarraEfectivo(duena) : ALTO_BARRA, desdeVista);
  try {
    Menu.buildFromTemplate(plantilla).popup({
      window: duena ? duena.win : undefined,
      x: pos.x, y: pos.y,
    });
  } catch (e) {
    try { Menu.buildFromTemplate(plantilla).popup(); } catch {}
  }
}

function estado(v) {
  const carpetaInfo = carpetaDescargasInfo();
  const a = activa(v);
  const url = a ? a.view.webContents.getURL() : '';
  return {
    version: VERSION,
    pestanas: v.pestanas.map(p => ({
      id: p.id,
      titulo: p.view.webContents.getTitle() || 'Nueva pestaña',
      cargando: p.view.webContents.isLoading(),
    })),
    activaId: v.activaId,
    url: esPaginaInterna(url) ? '' : url,
    incognito: !!v.incognito,
    puedeAtras: a ? a.view.webContents.navigationHistory.canGoBack() : false,
    puedeAdelante: a ? a.view.webContents.navigationHistory.canGoForward() : false,
    esFavorito: favoritos.some(f => f.url === url),
    favoritos,
    historial: v.incognito ? [] : historial,
    // Cada ventana ve sus descargas: las de incógnito no salen fuera.
    descargas: descargas.filter(d => !!d.incognito === !!v.incognito)
      .map(d => ({ ...d, estadoVisual: estadoVisualDescarga(d, r => fs.existsSync(r)) })),
    config, anunciosBloqueados, actualizacion,
    tiempoUsoSegundos: segundosUso(), tiempoUsoTexto: formatearUso(segundosUso()), tiempoUsoActivo: usoContador.activo,
    panelAbierto: v.panelAbierto || '',
    carpetaDescargasEfectiva: carpetaInfo.ruta,
    carpetaDescargasPersonalizada: carpetaInfo.personalizada,
    plataforma: process.platform,
  };
}
function enviarEstado(v) {
  if (!v || v.win.isDestroyed()) return;
  const e = estado(v);
  v.win.webContents.send('estado', e);
  if (v.vistaDescargas && !v.vistaDescargas.webContents.isDestroyed()) {
    v.vistaDescargas.webContents.send('estado', e);
  }
  if (v.vistaPanel && !v.vistaPanel.webContents.isDestroyed()) {
    v.vistaPanel.webContents.send('estado', e);
  }
  for (const p of v.pestanas) {
    if (!p.view.webContents.isDestroyed()
        && esPaginaInternaExacta(p.view.webContents.getURL(), __dirname)
        && p.view.webContents.getURL().endsWith('/descargas-pagina.html')) {
      p.view.webContents.send('estado', e);
    }
  }
}

// Panel de Descargas flotante estilo Edge: vista superpuesta encima
// de la página, compacta, sin empujar el contenido (foto de Sergio:
// antes ocupaba un espacio exagerado y empujaba la página).
function asegurarPanelDescargas(v) {
  if (v.vistaDescargas && !v.vistaDescargas.webContents.isDestroyed()) return v.vistaDescargas;
  const vista = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--canary-src=' + encodeURIComponent(__dirname)], // 1.5.9: puente solo en rutas exactas
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  try { vista.setBackgroundColor('#00000000'); } catch {}
  v.vistaDescargas = vista;
  vista.webContents.loadFile(path.join(__dirname, 'descargas.html'));
  vista.webContents.on('did-finish-load', () => enviarEstado(v));
  v.win.contentView.addChildView(vista);
  return vista;
}
function mostrarPanelDescargas(v, enfocar) {
  asegurarPanelDescargas(v);
  // Encima de las pestañas: re-añadirla la pone en primer plano.
  try {
    v.win.contentView.removeChildView(v.vistaDescargas);
    v.win.contentView.addChildView(v.vistaDescargas);
  } catch {}
  v.panelAbierto = '';
  v.descargasAbierto = true;
  colocarVistas(v);
  enviarEstado(v);
  if (enfocar) setTimeout(() => { try { v.vistaDescargas.webContents.focus(); } catch {} }, 60);
}
function ocultarPanelDescargas(v) {
  if (!v || !v.descargasAbierto) return;
  v.descargasAbierto = false;
  colocarVistas(v);
}

// Panel flotante de Configuración/Historial/Favoritos: igual que
// Descargas, vista superpuesta encima de la página y compacta.
// Antes vivía en la interfaz y reservaba su alto, así que al abrir
// Configuración la página se encogía/empujaba (foto de Sergio).
function asegurarPanelFlotante(v) {
  if (v.vistaPanel && !v.vistaPanel.webContents.isDestroyed()) return v.vistaPanel;
  const vista = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--canary-src=' + encodeURIComponent(__dirname)], // 1.5.9: puente solo en rutas exactas
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  try { vista.setBackgroundColor('#00000000'); } catch {}
  v.vistaPanel = vista;
  vista.webContents.loadFile(path.join(__dirname, 'panel.html'));
  vista.webContents.on('did-finish-load', () => enviarEstado(v));
  v.win.contentView.addChildView(vista);
  return vista;
}
function mostrarPanelFlotante(v, titulo) {
  asegurarPanelFlotante(v);
  ocultarPanelDescargas(v);
  try {
    v.win.contentView.removeChildView(v.vistaPanel);
    v.win.contentView.addChildView(v.vistaPanel);
  } catch {}
  v.panelAbierto = titulo;
  colocarVistas(v);
  enviarEstado(v);
  setTimeout(() => { try { v.vistaPanel.webContents.focus(); } catch {} }, 60);
}
function ocultarPanelFlotante(v) {
  if (!v || !v.panelAbierto) return;
  v.panelAbierto = '';
  colocarVistas(v);
  enviarEstado(v);
}
function enviarATodas() { for (const v of ventanas) enviarEstado(v); }
// Aviso flotante encima de la barra/logotipo, como pastilla
// oscura en la interfaz: NO reserva alto ni deja franja blanca
// abajo empujando la página (foto de Sergio).
function avisar(texto) {
  for (const v of ventanas) {
    if (v.win.isDestroyed()) continue;
    const enviar = () => {
      if (!v.win.isDestroyed()) v.win.webContents.send('aviso', texto);
    };
    if (v.win.webContents.isLoading()) v.win.webContents.once('did-finish-load', enviar);
    else enviar();
  }
}

// ---- Actualización sin entrar en GitHub (Sergio, 1.4.4) ----
// Antes (1.4.0) un solo fallo de descarga o al descomprimir caía
// en un catch que abría GitHub en el navegador para hacerlo a
// mano: eso le pasó a Sergio en el salto 1.4.0 -> 1.4.1. Ahora
// NUNCA se abre GitHub ni ningún navegador externo: se comprueba
// y se descarga sola en segundo plano al arrancar y cada 30 min,
// y el botón de Configuración instala lo ya descargado (o lo
// descarga e instala de una vez si aún no estaba).
const esperar = ms => new Promise(r => setTimeout(r, ms));
let comprobandoActualizacion = false;
let descargandoActualizacion = false;
let instalarTrasDescargar = false;
function registrarActualizacion(texto) {
  try {
    const ruta = rutaDatos('actualizacion.log');
    try {
      if (fs.statSync(ruta).size > 262144) fs.rmSync(ruta, { force: true });
    } catch {}
    fs.appendFileSync(ruta, new Date().toISOString() + ' ' + texto + '\n');
  } catch {}
}
function carpetaActualizacion() {
  return path.join(app.getPath('temp'), 'canary-navegador-update');
}
async function comprobarActualizacion(silencioso) {
  if (comprobandoActualizacion || descargandoActualizacion) return;
  if (['descargando', 'instalando', 'lista'].includes(actualizacion.estado)) return;
  comprobandoActualizacion = true;
  const anterior = actualizacion;
  actualizacion = { ...actualizacion, estado: 'comprobando', mensaje: 'Buscando actualización…' };
  enviarATodas();
  let resultado = null;
  for (let intento = 1; intento <= 3 && !resultado; intento++) {
    try {
      const r = await fetch(urlUltimaRelease(process.platform), {
        headers: { 'User-Agent': 'CanaryNavegador/' + VERSION, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000),
      });
      if (r.status === 404) {
        resultado = { estado: 'error',
          mensaje: 'Todavía no hay ninguna versión del navegador publicada'
            + ' para descargar. Cuando se publique, se actualizará aquí'
            + ' mismo, sin CanaryOS Update.' };
        break;
      }
      if (!r.ok) throw new Error('GitHub ' + r.status);
      resultado = interpretarRelease(await r.json(), VERSION, process.platform);
    } catch (e) {
      registrarActualizacion('comprobación intento ' + intento + ' falló: ' + (e && e.message));
      if (intento < 3) await esperar(1200 * intento);
    }
  }
  comprobandoActualizacion = false;
  if (!resultado) {
    // En segundo plano un fallo no molesta ni borra lo anterior:
    // se reintenta en el siguiente ciclo o con el botón.
    actualizacion = silencioso && anterior.estado !== 'sin-comprobar' ? anterior
      : { estado: 'error', mensaje: 'No se pudo comprobar si hay actualización. Revisa tu conexión y pulsa «Actualizar navegador» otra vez.' };
    enviarATodas();
    if (!silencioso) avisar(actualizacion.mensaje);
    return;
  }
  actualizacion = resultado;
  registrarActualizacion('comprobación: ' + resultado.estado
    + (resultado.versionNueva ? ' ' + resultado.versionNueva : ''));
  enviarATodas();
  if (resultado.estado === 'nueva' && resultado.asset
      && (config.actualizacionesAutomaticas || !silencioso)) {
    // Descarga sola en segundo plano, sin abrir nada. En Linux
    // también (0.9.5): el navegador se actualiza separado de
    // CanaryOS, en la carpeta del usuario y sin contraseña.
    descargarActualizacion(false);
  } else if (!silencioso) {
    avisar(resultado.mensaje);
  }
}
function detalleError(e) {
  if (!e) return 'error desconocido';
  const partes = [e.code, e.message].filter(Boolean);
  return partes.join(' ').slice(0, 300) || String(e).slice(0, 300);
}
function hashArchivo(ruta) {
  return new Promise((ok, mal) => {
    const h = crypto.createHash('sha256');
    const lector = fs.createReadStream(ruta);
    lector.on('data', t => h.update(t));
    lector.on('error', mal);
    lector.on('end', () => ok(h.digest('hex')));
  });
}
function ejecutar(comando, args) {
  // Captura stderr/stdout: antes solo quedaba «Command failed» y
  // Sergio solo veía el cartel, sin motivo.
  return new Promise((ok, mal) => execFile(comando, args,
    { windowsHide: true, timeout: 300000, maxBuffer: 4 * 1024 * 1024 },
    (e, stdout, stderr) => {
      if (!e) return ok();
      const salida = String(stderr || stdout || '').trim().slice(0, 400);
      mal(new Error(comando + ' falló' + (salida ? ': ' + salida : ': ' + detalleError(e))));
    }));
}
// 1.5.9 (fallo 4): firma Ed25519 del manifiesto. La clave
// pública de Sergio se hornea en src/clave-publica-
// actualizaciones.pem cuando la genere en su PC (la privada
// nunca sale de ahí). Con clave horneada, la Release debe
// traer manifiesto.json + manifiesto.json.sig válidos y que
// coincidan con el asset; sin clave todavía, manda el digest
// SHA-256 obligatorio y el registro lo dice sin mentir.
function clavePublicaActualizaciones() {
  try {
    const pem = fs.readFileSync(
      path.join(__dirname, 'clave-publica-actualizaciones.pem'), 'utf8');
    return pem.includes('BEGIN PUBLIC KEY') ? pem : '';
  } catch { return ''; }
}
async function verificarFirmaActualizacion(asset, versionNueva) {
  const clave = clavePublicaActualizaciones();
  if (!clave) {
    registrarActualizacion('firma: aún sin clave pública horneada; '
      + 'se exige digest SHA-256 de GitHub');
    return;
  }
  if (!asset.manifiestoUrl || !asset.firmaUrl) {
    throw new Error('la Release no trae manifiesto firmado');
  }
  const cab = { 'User-Agent': 'CanaryNavegador/' + VERSION };
  const [rMan, rSig] = await Promise.all([
    fetch(asset.manifiestoUrl, { headers: cab,
      signal: AbortSignal.timeout(30000) }),
    fetch(asset.firmaUrl, { headers: cab,
      signal: AbortSignal.timeout(30000) }),
  ]);
  if (!rMan.ok || !rSig.ok) throw new Error('no se pudo bajar el manifiesto firmado');
  const bytes = Buffer.from(await rMan.arrayBuffer());
  const firma = await rSig.text();
  if (!verificarFirmaManifiesto(bytes, firma, clave)) {
    throw new Error('firma del manifiesto no válida');
  }
  let manifiesto = null;
  try { manifiesto = JSON.parse(bytes.toString('utf8')); } catch {}
  if (!manifiestoCoincide(manifiesto, versionNueva, asset)) {
    throw new Error('el manifiesto firmado no coincide con el asset');
  }
  registrarActualizacion('firma Ed25519 del manifiesto verificada');
}
async function descargarActualizacion(instalarDespues) {
  if (instalarDespues) instalarTrasDescargar = true;
  if (!actualizacion.asset || descargandoActualizacion) return false;
  // 1.5.9: sin digest no hay descarga, nunca.
  if (!actualizacion.asset.sha256) {
    registrarActualizacion('descarga rechazada: GitHub no da digest SHA-256');
    actualizacion = { ...actualizacion, estado: 'error',
      mensaje: 'La actualización no trae huella SHA-256 de GitHub, '
        + 'así que no se descarga por seguridad.' };
    enviarATodas(); avisar(actualizacion.mensaje);
    return false;
  }
  descargandoActualizacion = true;
  const asset = actualizacion.asset;
  const versionNueva = actualizacion.versionNueva;
  // Carpeta de trabajo NUEVA en cada intento (1.4.4): antes se
  // reutilizaba %TEMP%\canary-navegador-update\extraido y se borraba
  // con rmSync; si Windows/Defender tenía bloqueado un archivo de la
  // extracción anterior, todo fallaba tras los intentos y solo
  // salía el cartel (1.4.2 -> 1.4.3, foto de Sergio). Ya no se
  // borra nada viejo: cada intento trabaja en su carpeta.
  const trabajo = path.join(carpetaActualizacion(),
    versionNueva + '-' + Date.now().toString(36) + '-'
    + Math.random().toString(36).slice(2, 8));
  const zip = path.join(trabajo, asset.nombre);
  try {
    await verificarFirmaActualizacion(asset, versionNueva);
    fs.mkdirSync(trabajo, { recursive: true });
    actualizacion = { ...actualizacion, estado: 'descargando', detalle: '',
      mensaje: 'Descargando Canary Navegador ' + versionNueva + ' en segundo plano…' };
    enviarATodas();
    registrarActualizacion('descargando ' + asset.nombre + ' en ' + trabajo);
    // Descarga con reintentos, reanudación (Range) y DOS rutas:
    // directa y por la API (otro host). Nunca se abre GitHub.
    const rutas = [{ url: asset.url, api: false }];
    if (asset.urlApi) rutas.push({ url: asset.urlApi, api: true });
    let descargado = false;
    let ultimoError = null;
    for (let intento = 1; intento <= 4 && !descargado; intento++) {
      const ruta = rutas[(intento - 1) % rutas.length];
      try {
        let ya = 0;
        try { ya = fs.statSync(zip).size; } catch {}
        if (asset.tamano && ya > asset.tamano) { fs.rmSync(zip, { force: true }); ya = 0; }
        if (!(asset.tamano && ya === asset.tamano && ya > 0)) {
          const cabeceras = { 'User-Agent': 'CanaryNavegador/' + VERSION };
          if (ruta.api) cabeceras.Accept = 'application/octet-stream';
          if (ya > 0) cabeceras.Range = 'bytes=' + ya + '-';
          registrarActualizacion('descarga intento ' + intento
            + (ruta.api ? ' por API' : ' directa') + ' desde byte ' + ya);
          const r = await fetch(ruta.url, {
            headers: cabeceras, redirect: 'follow',
            signal: AbortSignal.timeout(900000),
          });
          if (r.status === 416 && ya > 0) {
            // Ya estaba entero en disco.
          } else {
            if (!r.ok || !r.body) throw new Error('descarga HTTP ' + r.status);
            const reanuda = ya > 0 && r.status === 206;
            let recibido = reanuda ? ya : 0;
            let ultimoAviso = 0;
            const destino = fs.createWriteStream(zip, { flags: reanuda ? 'a' : 'w' });
            const lector = Readable.fromWeb(r.body);
            lector.on('data', trozo => {
              recibido += trozo.length;
              const ahora = Date.now();
              if (asset.tamano && ahora - ultimoAviso > 800) {
                ultimoAviso = ahora;
                const pct = Math.min(99, Math.round(100 * recibido / asset.tamano));
                actualizacion = { ...actualizacion, estado: 'descargando',
                  mensaje: 'Descargando Canary Navegador ' + versionNueva
                    + ' en segundo plano… ' + pct + '%' };
                enviarATodas();
              }
            });
            await pipeline(lector, destino);
          }
        }
        const tam = fs.statSync(zip).size;
        if (asset.tamano && tam !== asset.tamano) {
          throw new Error('tamaño ' + tam + ' de ' + asset.tamano);
        }
        const hash = await hashArchivo(zip);
        if (hash !== asset.sha256) {
          registrarActualizacion('sha256 esperado ' + asset.sha256 + ' recibido ' + hash);
          fs.rmSync(zip, { force: true }); // corrupto: de cero
          throw new Error('sha256 no coincide');
        }
        descargado = true;
        registrarActualizacion('descarga OK: ' + tam
          + ' bytes, sha256 verificado contra el digest de GitHub');
      } catch (e) {
        ultimoError = e;
        registrarActualizacion('descarga intento ' + intento + ' falló: ' + detalleError(e));
        if (intento < 4) {
          actualizacion = { ...actualizacion, estado: 'descargando',
            mensaje: 'La descarga se cortó; reintentando (' + (intento + 1) + ' de 4)…' };
          enviarATodas();
          await esperar(1500 * intento);
        }
      }
    }
    if (!descargado) throw ultimoError || new Error('descarga fallida');
    // Descomprimir: primero con el descompresor propio (Node, CRC
    // verificado, sin depender de PowerShell), luego tar.exe y
    // Expand-Archive. Cada método en su carpeta nueva.
    actualizacion = { ...actualizacion, estado: 'descargando',
      mensaje: 'Preparando la actualización ' + versionNueva + '…' };
    enviarATodas();
    if (process.platform === 'linux') {
      const rutaActualizado = await instalarPaqueteLinux(zip, versionNueva);
      descargandoActualizacion = false;
      actualizacion = { ...actualizacion, estado: 'lista', rutaActualizado,
        rutaInstalador: '', detalle: '',
        mensaje: 'Actualización ' + versionNueva + ' instalada en tu'
          + ' carpeta de usuario. Pulsa «Instalar actualización» en'
          + ' Configuración para reiniciar con ella; no hace falta'
          + ' CanaryOS Update ni contraseña.' };
      registrarActualizacion('actualización Linux ' + versionNueva
        + ' instalada en ' + rutaActualizado);
      enviarATodas();
      if (instalarTrasDescargar) {
        instalarTrasDescargar = false;
        await instalarActualizacion();
      } else {
        avisar('Actualización ' + versionNueva
          + ' lista. Reinicia desde Configuración.');
      }
      return true;
    }
    if (/\.exe$/i.test(asset.nombre)) {
      // 1.5.8: el asset ES el instalador .exe con icono ola.
      if (fs.statSync(zip).size < 1000000) throw new Error('instalador .exe no valido');
      descargandoActualizacion = false;
      actualizacion = { ...actualizacion, estado: 'lista', rutaInstalador: zip, detalle: '',
        mensaje: 'Actualizacion ' + versionNueva + ' descargada y lista. '
          + 'Pulsa «Instalar actualizacion» en Configuracion: se cierra y se abre solo.' };
      registrarActualizacion('instalador .exe listo: ' + zip);
      enviarATodas();
      if (instalarTrasDescargar) { instalarTrasDescargar = false; await instalarActualizacion(); }
      else avisar('Actualizacion ' + versionNueva + ' lista. Instalala desde Configuracion, sin entrar en GitHub.');
      return true;
    }
    const metodos = [
      ['propio', async dest => { await descomprimirZip(zip, dest); }],
      ['tar.exe', dest => ejecutar('tar.exe', ['-xf', zip, '-C', dest])],
      ['Expand-Archive', dest => ejecutar('powershell.exe',
        ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command',
         "Expand-Archive -LiteralPath '" + zip.replace(/'/g, "''") +
         "' -DestinationPath '" + dest.replace(/'/g, "''") + "' -Force"])],
    ];
    let rutaInstalador = '';
    let errorExtraccion = null;
    for (let i = 0; i < metodos.length && !rutaInstalador; i++) {
      const [nombre, fn] = metodos[i];
      const dest = path.join(trabajo, 'extraido-' + nombre.replace(/[^a-z]/gi, ''));
      try {
        fs.mkdirSync(dest, { recursive: true });
        await fn(dest);
        const bat = path.join(dest, 'Instalar-CanaryNavegador.bat');
        const exe = path.join(dest, 'CanaryNavegador-win32-x64', 'CanaryNavegador.exe');
        if (!fs.existsSync(bat)) throw new Error('sin instalador en el ZIP');
        if (!fs.existsSync(exe) || fs.statSync(exe).size < 1000000) {
          throw new Error('sin CanaryNavegador.exe válido en el ZIP');
        }
        rutaInstalador = bat;
        registrarActualizacion('descomprimido con ' + nombre + ' en ' + dest);
      } catch (e) {
        errorExtraccion = e;
        registrarActualizacion('descomprimir con ' + nombre + ' falló: ' + detalleError(e));
      }
    }
    if (!rutaInstalador) throw errorExtraccion || new Error('no se pudo descomprimir');
    descargandoActualizacion = false;
    actualizacion = { ...actualizacion, estado: 'lista', rutaInstalador, detalle: '',
      mensaje: 'Actualización ' + versionNueva + ' descargada y lista. '
        + 'Pulsa «Instalar actualización» en Configuración: se cierra y se abre solo.' };
    registrarActualizacion('actualización ' + versionNueva + ' lista para instalar');
    enviarATodas();
    if (instalarTrasDescargar) {
      instalarTrasDescargar = false;
      await instalarActualizacion();
    } else {
      avisar('Actualización ' + versionNueva + ' lista. Instálala desde Configuración, sin entrar en GitHub.');
    }
    return true;
  } catch (e) {
    descargandoActualizacion = false;
    instalarTrasDescargar = false;
    const detalle = detalleError(e);
    registrarActualizacion('descarga/instalación falló: ' + detalle
      + (e && e.stack ? '\n' + String(e.stack).slice(0, 800) : ''));
    // Sin abrir GitHub ni navegador externo, nunca. El motivo queda
    // visible en Configuración y en actualizacion.log, no solo el
    // cartel: Sergio puede copiar el diagnóstico y pasarlo.
    actualizacion = { ...actualizacion, estado: 'error', detalle,
      mensaje: 'No se pudo preparar la actualización tras varios intentos. '
        + 'Motivo: ' + detalle + '. Pulsa «Reintentar instalación automática».' };
    enviarATodas(); avisar(actualizacion.mensaje);
    return false;
  }
}
// --- Actualización Linux separada de CanaryOS (0.9.5) ---
// El paquete (tar.gz con app.asar en la raíz, o el .asar suelto)
// se instala en ~/.local/share/canary-navegador/actualizado/ sin
// contraseña y sin esperar a CanaryOS Update. El lanzador del
// sistema prefiere ese app.asar si existe (ver informe/apply).
function carpetaActualizadoLinux() {
  return path.join(app.getPath('home'), '.local', 'share',
    'canary-navegador', 'actualizado');
}
function buscarAsar(dir, profundidad) {
  const directos = [path.join(dir, 'app.asar'),
    path.join(dir, 'resources', 'app.asar'),
    path.join(dir, 'CanaryNavegador-linux-x64', 'resources', 'app.asar')];
  for (const r of directos) if (fsReal.existsSync(r)) return r;
  if (profundidad <= 0) return '';
  let entradas = [];
  try { entradas = fsReal.readdirSync(dir, { withFileTypes: true }); } catch {}
  for (const e of entradas) {
    if (!e.isDirectory()) continue;
    const r = buscarAsar(path.join(dir, e.name), profundidad - 1);
    if (r) return r;
  }
  return '';
}
async function instalarPaqueteLinux(archivo, versionNueva) {
  const base = path.dirname(carpetaActualizadoLinux());
  const destinoDir = carpetaActualizadoLinux();
  const tmp = path.join(base, 'actualizado.tmp-' + Date.now().toString(36));
  fsReal.mkdirSync(tmp, { recursive: true });
  try {
    let asar = '';
    if (/\.asar$/i.test(archivo)) {
      asar = path.join(tmp, 'app.asar');
      fsReal.copyFileSync(archivo, asar);
    } else {
      await ejecutar('tar', ['-xzf', archivo, '-C', tmp]);
      asar = buscarAsar(tmp, 3);
    }
    if (!asar || !fsReal.existsSync(asar)
        || fsReal.statSync(asar).size < 100000) {
      throw new Error('el paquete de Linux no trae un app.asar válido');
    }
    fsReal.mkdirSync(destinoDir, { recursive: true });
    // Copia + renombrado en el mismo disco: nunca queda un
    // app.asar a medias si algo se corta.
    const nuevo = path.join(destinoDir, 'app.asar.nuevo');
    fsReal.copyFileSync(asar, nuevo);
    fsReal.renameSync(nuevo, path.join(destinoDir, 'app.asar'));
    fsReal.writeFileSync(path.join(destinoDir, 'version.json'),
      JSON.stringify({ version: versionNueva, fecha: Date.now(),
        repo: 'canaryos-navegador-linux' }));
    return path.join(destinoDir, 'app.asar');
  } finally {
    try { fsReal.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}
// Si CanaryOS Update ya trajo una versión igual o más nueva que la
// instalada en la carpeta del usuario, esa copia sobra: borrarla
// para que el lanzador no vuelva a una versión vieja.
function limpiarActualizadoViejoLinux() {
  if (process.platform !== 'linux') return;
  try {
    const dir = carpetaActualizadoLinux();
    const marca = JSON.parse(
      fsReal.readFileSync(path.join(dir, 'version.json'), 'utf8'));
    const corriendoDesdeActualizado =
      !!process.env.CANARY_ACTUALIZADO_CARGADO
      || String(app.getAppPath() || '').includes(
        path.join('canary-navegador', 'actualizado'));
    if (!corriendoDesdeActualizado && marca.version
        && compararVersiones(marca.version, VERSION) <= 0) {
      fsReal.rmSync(path.join(dir, 'app.asar'), { force: true });
      fsReal.rmSync(path.join(dir, 'version.json'), { force: true });
      registrarActualizacion('copia actualizada ' + marca.version
        + ' retirada: el sistema ya trae ' + VERSION);
    }
  } catch {}
}

async function instalarActualizacion() {
  if (process.platform === 'linux') {
    // Reiniciar ya con el app.asar actualizado, sin CanaryOS
    // Update y sin contraseña. Si aún no está descargado, se
    // descarga e instala de una vez.
    if (actualizacion.estado === 'descargando') {
      instalarTrasDescargar = true; return;
    }
    if (actualizacion.estado === 'instalando') return;
    if (actualizacion.estado !== 'lista'
        || !actualizacion.rutaActualizado
        || !fsReal.existsSync(actualizacion.rutaActualizado)
        || fsReal.statSync(actualizacion.rutaActualizado).size < 100000) {
      if (actualizacion.asset) await descargarActualizacion(true);
      else await comprobarActualizacion(false);
      return;
    }
    actualizacion = { ...actualizacion, estado: 'instalando',
      mensaje: 'Reiniciando con la actualización… el navegador se'
        + ' cerrará y se abrirá solo.' };
    enviarATodas(); avisar(actualizacion.mensaje);
    registrarActualizacion('reiniciando con ' + actualizacion.rutaActualizado);
    guardar('actualizacion-instalada.json',
      { version: actualizacion.versionNueva, fecha: Date.now() });
    // Sin pasar el app.asar como argumento: el binario empaquetado
    // lo ignora y arrancaría el código del sistema (bucle 1.0.4).
    // Al arrancar, el bootstrap de arriba carga el actualizado.
    const hijo = spawn(process.execPath,
      ['--no-sandbox', '--disable-dev-shm-usage'],
      { detached: true, stdio: 'ignore',
        env: { ...process.env, CANARY_ACTUALIZADO_CARGADO: '' } });
    hijo.on('error', e => registrarActualizacion(
      'reinicio actualizado no arrancó: ' + detalleError(e)));
    hijo.unref();
    setTimeout(() => app.quit(), 800);
    return;
  }
  // Botón «Instalar»: si aún no está descargada, la descarga y la
  // instala de una vez. Todo dentro del navegador, sin GitHub.
  if (actualizacion.estado === 'descargando') { instalarTrasDescargar = true; return; }
  if (actualizacion.estado === 'instalando') return;
  if (actualizacion.estado !== 'lista') {
    if (actualizacion.asset) await descargarActualizacion(true);
    else await comprobarActualizacion(false);
    return;
  }
  const bat = actualizacion.rutaInstalador
    || path.join(carpetaActualizacion(), 'extraido', 'Instalar-CanaryNavegador.bat');
  if (!fs.existsSync(bat)) {
    // La carpeta temporal se limpió: volver a prepararla e instalar.
    actualizacion = { ...actualizacion, estado: 'nueva', rutaInstalador: '' };
    await descargarActualizacion(true);
    return;
  }
  actualizacion = { ...actualizacion, estado: 'instalando',
    mensaje: 'Instalando la actualización… el navegador se cerrará y se abrirá solo.' };
  enviarATodas(); avisar(actualizacion.mensaje);
  registrarActualizacion('instalando ' + actualizacion.versionNueva + ' con ' + bat);
  guardar('actualizacion-instalada.json',
    { version: actualizacion.versionNueva, fecha: Date.now() });
  // 1.5.9 (fallo 9): el instalador .exe es NSIS y su silencioso
  // es /S, no /AUTO (eso solo lo entiende el .bat heredado).
  // Antes se lanzaba el .exe vía cmd con /AUTO y salía el
  // asistente en vez de instalarse solo.
  const esExe = /\.exe$/i.test(bat);
  const hijo = esExe
    ? spawn(bat, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true })
    : spawn('cmd.exe', ['/d', '/s', '/c', '"' + bat + '" /AUTO'],
        { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
  hijo.on('error', e => registrarActualizacion('instalador no arrancó: ' + detalleError(e)));
  hijo.unref();
  setTimeout(() => app.quit(), 800);
}

function colocarVistas(v) {
  if (!v || v.win.isDestroyed()) return;
  const [ancho, alto] = v.win.getContentSize();
  const y = altoBarraEfectivo(v); // 1.4.8: barra oculta en completa
  for (const p of v.pestanas) {
    p.view.setBounds({ x: 0, y, width: ancho, height: Math.max(0, alto - y) });
    p.view.setVisible(p.id === v.activaId);
    if (p.id === v.activaId) {
      try { p.view.webContents.invalidate(); } catch {} // canary-render2-089
    }
  }
  if (v.vistaDescargas && !v.vistaDescargas.webContents.isDestroyed()) {
    const anchoPanel = Math.min(360, Math.max(280, ancho - 16));
    const yPanel = y + 2;
    const altoPanel = Math.min(v.altoDescargas || 340, Math.max(160, alto - yPanel - 8));
    v.vistaDescargas.setBounds({
      x: ancho - anchoPanel - 8, y: yPanel, width: anchoPanel, height: altoPanel,
    });
    v.vistaDescargas.setVisible(!!v.descargasAbierto);
  }
  if (v.vistaPanel && !v.vistaPanel.webContents.isDestroyed()) {
    const anchoPanel = Math.min(440, Math.max(300, ancho - 16));
    const yPanel = y + 2;
    const altoPanel = Math.min(v.altoPanelFlotante || 420, Math.max(160, alto - yPanel - 8));
    v.vistaPanel.setBounds({
      x: ancho - anchoPanel - 8, y: yPanel, width: anchoPanel, height: altoPanel,
    });
    v.vistaPanel.setVisible(!!v.panelAbierto);
  }
}

function vigilarRatonEnCompleta(v) {
  if (v.vigilanciaRaton) return;
  v.vigilanciaRaton = setInterval(() => {
    if (!v || v.win.isDestroyed() || !enPantallaCompleta(v)) {
      clearInterval(v.vigilanciaRaton); v.vigilanciaRaton = null;
      if (v && v.barraRevelada) { v.barraRevelada = false; colocarVistas(v); }
      return;
    }
    let cursor = null;
    try { cursor = screen.getCursorScreenPoint(); } catch {}
    const limites = v.win.getBounds();
    if (!v.barraRevelada && cursorEnBordeSuperior(cursor, limites)) {
      v.barraRevelada = true; colocarVistas(v);
    } else if (v.barraRevelada && cursorFueraDeBarra(cursor, limites)) {
      v.barraRevelada = false; colocarVistas(v);
    }
  }, 120);
}
function alEntrarCompleta(v) {
  v.barraRevelada = false;
  ocultarPanelDescargas(v); ocultarPanelFlotante(v);
  colocarVistas(v);
  vigilarRatonEnCompleta(v);
}
function alSalirCompleta(v) {
  v.barraRevelada = false;
  colocarVistas(v);
}
function manejarTeclaCompleta(v, input) {
  if (!input || input.type !== 'keyDown') return false;
  const accion = accionTecla(input.key, v);
  if (!accion) return false;
  if (accion === 'alternar-ventana') {
    v.ventanaCompleta = !v.win.isFullScreen();
    v.win.setFullScreen(v.ventanaCompleta);
  } else if (accion === 'salir-ventana') {
    v.ventanaCompleta = false;
    v.win.setFullScreen(false);
  }
  return true;
}

function engancharPestana(v, p) {
  v.pestanas.push(p);
  v.activaId = p.id;
  v.win.contentView.addChildView(p.view);
  for (const vista of [v.vistaPanel, v.vistaDescargas]) {
    if (vista && !vista.webContents.isDestroyed()) {
      try {
        v.win.contentView.removeChildView(vista);
        v.win.contentView.addChildView(vista);
      } catch {}
    }
  }
  colocarVistas(v);
  enviarEstado(v);
}

function obtenerSesionIncognito() {
  // Sin «persist:» la sesión vive solo en memoria: cookies, caché y
  // almacenamiento desaparecen al cerrar el navegador (y los
  // limpiamos a mano al cerrar la última ventana de incógnito).
  if (!sesionIncognito) {
    sesionIncognito = session.fromPartition('canary-incognito');
    configurarSesion(sesionIncognito, true);
  }
  return sesionIncognito;
}

// 1.5.4/1.0.4: vuelta al UA estilo 1.5.0 en TODO (token
// canary-navegador/<versión>, sin Electron), en pestañas y
// sesión. Decisión de Sergio: prioridad que YouTube no se corte
// en el anuncio, aunque WhatsApp Web pueda volver a rechazar
// este UA como hacía antes de 1.5.1. Nada de UA por destino.
// Limpieza única de cookies/caché/storage de YouTube y sus
// dominios de vídeo/imágenes (ver limpieza-youtube.js), solo la
// primera vez que arranca esta versión y solo sesión normal.
// Puede pedir iniciar sesión en YouTube otra vez; el resto del
// perfil (favoritos, historial, otros sitios) no se toca.
async function limpiarYoutubeUnaVez() {
  if (!debeLimpiarYoutube(cargar(MARCA_LIMPIEZA_YOUTUBE, null))) return;
  const ses = session.defaultSession;
  const origenes = new Set(origenesLimpieza());
  try {
    const cookies = await ses.cookies.get({});
    for (const c of cookies) {
      if (!esDominioLimpieza(c.domain)) continue;
      const host = String(c.domain || '').replace(/^\.+/, '');
      if (host) origenes.add('https://' + host);
      try {
        await ses.cookies.remove(
          'https://' + host + (c.path || '/'), c.name);
      } catch {}
    }
  } catch {}
  try {
    if (typeof ses.clearData === 'function') {
      await ses.clearData({
        dataTypes: ['cache', 'cookies', 'indexedDB', 'localStorage',
          'serviceWorkers', 'fileSystems', 'webSQL', 'backgroundFetch'],
        origins: [...origenes],
      });
    } else {
      for (const origen of origenes) {
        try { await ses.clearStorageData({ origin: origen }); } catch {}
      }
    }
  } catch {}
  guardar(MARCA_LIMPIEZA_YOUTUBE,
    { hecha: true, version: VERSION, fecha: new Date().toISOString() });
}

function nuevaPestana(v, url) {
  const view = new WebContentsView({
    webPreferences: {
      // El preload solo expone la API en páginas internas propias
      // (ver preload.js); en webs no expone nada.
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--canary-src=' + encodeURIComponent(__dirname)], // 1.5.9: puente solo en rutas exactas
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      ...(v.incognito ? { session: obtenerSesionIncognito() } : {}),
    },
  });
  const p = { id: siguienteId++, view, incognito: !!v.incognito };
  const wc = view.webContents;
  // 1.5.4: UA estilo 1.5.0 con token canary, en todo.
  wc.setUserAgent(agenteCanary(process.versions.chrome, process.platform, VERSION));
  wc.setWindowOpenHandler(({ url: destino }) => {
    const d = duenaDe(p); if (d) nuevaPestana(d, destino);
    return { action: 'deny' };
  });
  const alCambiar = () => {
    const u = wc.getURL();
    if (!p.incognito && u && !esInicio(u) && !wc.isLoading()) {
      if (!historial.length || historial[0].url !== u) {
        historial.unshift({ titulo: wc.getTitle() || u, url: u });
        historial = historial.slice(0, 300);
        guardarPrivado('historial.json', historial);
      }
    }
    enviarEstado(duenaDe(p));
  };
  wc.on('did-navigate', alCambiar);
  wc.on('did-navigate-in-page', alCambiar);
  wc.on('page-title-updated', () => enviarEstado(duenaDe(p)));
  wc.on('did-start-loading', () => enviarEstado(duenaDe(p)));
  wc.on('did-stop-loading', alCambiar);
  wc.on('context-menu', (_e, params) => menuContextual(p, params, true));
  wc.on('enter-html-full-screen', () => {
    const d = duenaDe(p); if (!d) return;
    d.htmlCompleta = true;
    if (!d.win.isFullScreen()) d.win.setFullScreen(true);
    alEntrarCompleta(d);
  });
  wc.on('leave-html-full-screen', () => {
    const d = duenaDe(p); if (!d) return;
    d.htmlCompleta = false;
    if (!d.ventanaCompleta && d.win.isFullScreen()) d.win.setFullScreen(false);
    alSalirCompleta(d);
  });
  wc.on('before-input-event', (e, input) => {
    const d = duenaDe(p);
    if (d && manejarTeclaCompleta(d, input)) e.preventDefault();
  });
  wc.on('focus', () => { const d = duenaDe(p); ocultarPanelDescargas(d); ocultarPanelFlotante(d); });
  wc.on('will-navigate', (e, destino) => {
    // Formulario de la página de inicio: google.com va directo a
    // Google, no a buscarlo como texto (fallo de Sergio).
    if (esInicio(wc.getURL()) && /^https:\/\/(www\.)?google\.com\/search\?q=/.test(destino)) {
      e.preventDefault();
      let q = '';
      try { q = new URL(destino).searchParams.get('q') || ''; } catch {}
      wc.loadURL(normalizar(q, inicioDe(v), config.buscador));
    }
  });
  const inyectarEnPagina = () => {
    if (esInicio(wc.getURL())) {
      if (!p.incognito) {
        wc.executeJavaScript("document.body.classList.toggle('oscuro',"
          + (config.tema === 'oscuro') + ')').catch(() => {});
      }
      return;
    }
    // 1.5.3: en YouTube ni se inyecta el script del bloqueador
    // (silenciar/saltar/ocultar capas dejaba el vídeo en error
    // en el corte de anuncio, foto de Sergio).
    if (config.bloqueador
        && !/(^|\.)youtube(-nocookie)?\.com$/i.test(safeHost(wc.getURL()))) {
      wc.executeJavaScript(SCRIPT_PAGINA).catch(() => {});
    }
  };
  wc.on('dom-ready', inyectarEnPagina);
  // YouTube navega sin recargar: el script se protege solo contra
  // duplicados, así que reinyectar es barato y cubre si se perdió.
  wc.on('did-navigate-in-page', inyectarEnPagina);
  engancharPestana(v, p);
  wc.loadURL(normalizar(url || '', inicioDe(v), config.buscador));
  return p;
}

function cerrarPestana(v, id) {
  const i = v.pestanas.findIndex(p => p.id === id);
  if (i < 0) return;
  const [p] = v.pestanas.splice(i, 1);
  v.win.contentView.removeChildView(p.view);
  p.view.webContents.close();
  if (v.activaId === id) v.activaId = v.pestanas.length ? v.pestanas[Math.max(0, i - 1)].id : null;
  if (!v.pestanas.length) { nuevaPestana(v, inicioDe(v)); return; }
  colocarVistas(v);
  enviarEstado(v);
}

// Mover una pestaña arrastrando, como Chrome/Edge: antesDeId es la
// pestaña delante de la que queda (null = al final).
function moverPestana(v, datos) {
  if (!datos) return;
  const i = v.pestanas.findIndex(p => p.id === datos.id);
  if (i < 0) return;
  const [p] = v.pestanas.splice(i, 1);
  let j = datos.antesDeId == null ? v.pestanas.length
    : v.pestanas.findIndex(q => q.id === datos.antesDeId);
  if (j < 0) j = v.pestanas.length;
  v.pestanas.splice(j, 0, p);
  enviarEstado(v);
}

// Separar una pestaña a su propia ventana, sin recargar la página.
function separarPestana(v, id) {
  const i = v.pestanas.findIndex(p => p.id === (id || v.activaId));
  if (i < 0 || v.pestanas.length < 2) return;
  const [p] = v.pestanas.splice(i, 1);
  v.win.contentView.removeChildView(p.view);
  if (v.activaId === p.id) v.activaId = v.pestanas[Math.max(0, i - 1)].id;
  colocarVistas(v); enviarEstado(v);
  crearVentana(null, p, v.incognito);
}

function crearVentana(urlInicial, pestanaExistente, incognito) {
  const esIncognito = pestanaExistente ? !!pestanaExistente.incognito : !!incognito;
  const estadoPrevio = esIncognito ? null : estadoVentanaGuardado();
  const limites = estadoPrevio && estadoPrevio.limites;
  const win = new BrowserWindow({
    width: limites ? limites.width : 1100, height: limites ? limites.height : 720,
    ...(limites ? { x: limites.x, y: limites.y } : {}),
    minWidth: 640, minHeight: 420,
    title: esIncognito ? 'Incógnito — Canary Navegador' : 'Canary Navegador',
    icon: path.join(__dirname, '..', 'assets', 'canary-navegador.png'),
    autoHideMenuBar: true,
    // 1.5.7: no enseñar la ventana hasta que pinte (foto Sergio:
    // ventana transparente colgada tras actualizar). Fondo opaco
    // y show en ready-to-show, con red de seguridad a los 3 s.
    show: false,
    backgroundColor: esIncognito || config.tema === 'oscuro' ? '#202124' : '#d7e3f2',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--canary-src=' + encodeURIComponent(__dirname)], // 1.5.9: puente solo en rutas exactas
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  // La vista web nativa tapa el HTML debajo de la barra; los
  // paneles son vistas superpuestas y no empujan la página.
  const v = { win, pestanas: [], activaId: null, incognito: esIncognito, vistaDescargas: null, descargasAbierto: false, altoDescargas: 340, vistaPanel: null, panelAbierto: '', altoPanelFlotante: 420, htmlCompleta: false, ventanaCompleta: false, barraRevelada: false, vigilanciaRaton: null };
  ventanas.add(v);
  // Abrir como se cerro: maximizada / pantalla completa. La
  // primera vez (sin estado guardado) abre maximizada, grande.
  if (!esIncognito) {
    // canary-render2-089: grande tras cargar, con repintado
    let agrandada089 = false;
    const agrandar089 = () => {
      if (agrandada089 || win.isDestroyed()) return;
      agrandada089 = true;
      if (estadoPrevio && estadoPrevio.pantallaCompleta) win.setFullScreen(true);
      else if (!estadoPrevio || estadoPrevio.maximizada) win.maximize();
      const repintar089 = () => {
        if (win.isDestroyed()) return;
        colocarVistas(v); enviarEstado(v);
        try { win.webContents.invalidate(); } catch {}
        for (const p of v.pestanas) {
          try { p.view.webContents.invalidate(); } catch {}
        }
      };
      setTimeout(repintar089, 200);
      setTimeout(repintar089, 700);
    };
    win.webContents.once('did-finish-load',
      () => setTimeout(agrandar089, 600));
    setTimeout(agrandar089, 5000);
    let temporizadorVentana = null;
    const recordar = () => {
      clearTimeout(temporizadorVentana);
      temporizadorVentana = setTimeout(() => guardarEstadoVentana(win), 250);
    };
    win.on('resize', recordar);
    win.on('move', recordar);
    win.on('maximize', recordar);
    win.on('unmaximize', recordar);
    win.on('enter-full-screen', recordar);
    win.on('leave-full-screen', recordar);
    win.on('close', () => guardarEstadoVentana(win));
  }
  win.webContents.on('context-menu', (_e, params) => {
    const p = activa(v);
    if (p) menuContextual(p, params, false);
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (manejarTeclaCompleta(v, input)) e.preventDefault();
  });
  win.on('enter-full-screen', () => {
    if (!v.htmlCompleta) { v.ventanaCompleta = true; alEntrarCompleta(v); }
  });
  win.on('leave-full-screen', () => {
    v.ventanaCompleta = false;
    if (!v.htmlCompleta) alSalirCompleta(v);
  });
  win.once('ready-to-show', () => { if (!win.isDestroyed()) win.show(); });
  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  }, 3000);
  win.loadFile(path.join(__dirname, 'interfaz.html'));
  for (const ev of ['focus', 'blur', 'minimize', 'restore', 'show', 'hide']) {
    win.on(ev, () => marcarUso());
  }
  win.on('resize', () => colocarVistas(v));
  // canary-ventana-089: recolocar al maximizar/pantalla completa
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen',
                    'leave-full-screen', 'restore', 'move']) {
    win.on(ev, () => { colocarVistas(v); setTimeout(() => colocarVistas(v), 120); });
  }
  win.webContents.on('did-finish-load', () => {
    if (pestanaExistente) engancharPestana(v, pestanaExistente);
    else if (!v.pestanas.length) nuevaPestana(v, urlInicial || inicioDe(v));
    colocarVistas(v); enviarEstado(v);
  });
  win.on('closed', async () => {
    for (const p of v.pestanas) { try { p.view.webContents.close(); } catch {} }
    if (v.vistaDescargas) { try { v.vistaDescargas.webContents.close(); } catch {} }
    if (v.vistaPanel) { try { v.vistaPanel.webContents.close(); } catch {} }
    ventanas.delete(v);
    // Última ventana de incógnito: borrar cookies/caché/datos de la
    // sesión en memoria y su lista de descargas, como Chrome/Edge.
    if (v.incognito && ![...ventanas].some(x => x.incognito)) {
      descargas = descargas.filter(d => !d.incognito);
      if (sesionIncognito) {
        try {
          await sesionIncognito.clearStorageData();
          await sesionIncognito.clearCache();
          await sesionIncognito.clearAuthCache();
        } catch {}
      }
      enviarATodas();
    }
  });
  return v;
}

// 1.5.9 (fallo 2): permisos web. Sin handler Electron aprueba
// TODO (cámara, micro, ubicación...) sin preguntar. Ahora:
// denegar por defecto, preguntar por origen con diálogo y
// recordar la decisión si Sergio marca la casilla. En
// incógnito no se guarda nada en disco.
let decisionesPermisos = null;
function cargarDecisionesPermisos() {
  if (!decisionesPermisos) {
    const d = cargar('permisos.json', {});
    decisionesPermisos = (d && typeof d === 'object') ? d : {};
  }
  return decisionesPermisos;
}
function guardarDecisionPermiso(origen, permiso, concedido) {
  const d = cargarDecisionesPermisos();
  if (!d[origen]) d[origen] = {};
  d[origen][permiso] = !!concedido;
  guardar('permisos.json', d);
}
function configurarPermisos(ses, esIncognito) {
  ses.setPermissionRequestHandler(async (wc, permiso, callback, detalles) => {
    const clase = clasificarPermiso(permiso);
    if (clase === 'libre') return callback(true);
    if (clase === 'denegado') return callback(false);
    const origen = origenDe((detalles && detalles.requestingUrl)
      || (wc && !wc.isDestroyed() ? wc.getURL() : ''));
    if (!origen) return callback(false);
    if (!esIncognito) {
      const guardada = decisionGuardada(
        cargarDecisionesPermisos(), origen, permiso);
      if (guardada !== null) return callback(guardada);
    }
    const duena = BrowserWindow.getFocusedWindow();
    const opciones = {
      type: 'question',
      title: 'Permiso solicitado',
      message: origen + ' quiere '
        + (PERMISOS_PREGUNTABLES[permiso] || permiso) + '.',
      detail: 'Si no lo esperabas, pulsa «Bloquear».',
      buttons: ['Bloquear', 'Permitir'],
      defaultId: 0, cancelId: 0,
      checkboxLabel: esIncognito ? undefined
        : 'Recordar mi decisión para este sitio',
      checkboxChecked: false,
    };
    try {
      const r = duena ? await dialog.showMessageBox(duena, opciones)
        : await dialog.showMessageBox(opciones);
      const concedido = r.response === 1;
      if (!esIncognito && r.checkboxChecked) {
        guardarDecisionPermiso(origen, permiso, concedido);
      }
      callback(concedido);
    } catch { callback(false); }
  });
  ses.setPermissionCheckHandler((wc, permiso, origenSolicitante) => {
    const clase = clasificarPermiso(permiso);
    if (clase === 'libre') return true;
    if (clase === 'denegado' || esIncognito) return false;
    const origen = origenDe(origenSolicitante
      || (wc && !wc.isDestroyed() ? wc.getURL() : ''));
    return decisionGuardada(cargarDecisionesPermisos(),
      origen, permiso) === true;
  });
  try { ses.setDevicePermissionHandler(() => false); } catch {}
  // Captura de pantalla: preguntar siempre, nunca en silencio.
  try {
    ses.setDisplayMediaRequestHandler(async (peticion, callback) => {
      const origen = origenDe(peticion.securityOrigin || '');
      const duena = BrowserWindow.getFocusedWindow();
      const opciones = {
        type: 'warning', title: 'Compartir pantalla',
        message: (origen || 'Una página')
          + ' quiere grabar tu pantalla.',
        detail: 'Solo acepta si eres tú quien ha iniciado una '
          + 'videollamada o grabación.',
        buttons: ['Bloquear', 'Compartir pantalla'],
        defaultId: 0, cancelId: 0,
      };
      try {
        const r = duena ? await dialog.showMessageBox(duena, opciones)
          : await dialog.showMessageBox(opciones);
        if (r.response !== 1) return callback({});
        const fuentes = await desktopCapturer.getSources(
          { types: ['screen'] });
        if (!fuentes.length) return callback({});
        callback({ video: fuentes[0] });
      } catch { callback({}); }
    });
  } catch {}
}
// 1.5.9 (fallo 6): antiphishing básico local. Si la dirección
// huele a imitación, se cancela la carga y se pregunta; solo
// sigue si Sergio acepta, y solo esa URL exacta esa vez.
const urlsPhishingAceptadas = new Set();
async function preguntarPhishing(url, motivo, wc) {
  const duena = BrowserWindow.getFocusedWindow();
  const opciones = {
    type: 'warning', title: 'Posible página de engaño',
    message: 'Canary Navegador ha detenido esta página.',
    detail: motivo + '\n\nDirección: ' + url
      + '\n\nSi no estás seguro, vuelve atrás.',
    buttons: ['Volver atrás (recomendado)', 'Abrir de todos modos'],
    defaultId: 0, cancelId: 0,
  };
  try {
    const r = duena ? await dialog.showMessageBox(duena, opciones)
      : await dialog.showMessageBox(opciones);
    if (r.response === 1 && wc && !wc.isDestroyed()) {
      urlsPhishingAceptadas.add(url);
      setTimeout(() => urlsPhishingAceptadas.delete(url), 60000);
      wc.loadURL(url);
    }
  } catch {}
}

// Bloqueador + descargas para una sesión (normal o incógnito).
function configurarSesion(ses, esIncognito) {
  configurarPermisos(ses, esIncognito);
  // 1.5.4: sesión con UA estilo 1.5.0 (token canary), como las
  // pestañas y como en 1.5.0.
  try { ses.setUserAgent(agenteCanary(process.versions.chrome, process.platform, VERSION)); } catch {}
  // Bloqueador de anuncios propio: corta peticiones a dominios de
  // publicidad/rastreo (nunca la página principal que visitas).
  ses.webRequest.onBeforeRequest((details, cb) => {
    // 1.5.2: pagina real de la pestaña que pide (el referrer
    // falta en peticiones del reproductor de YouTube; cortarlas
    // dejaba el vídeo en error). En YouTube no se corta nada.
    let paginaActual = '';
    try {
      const wc = details.webContentsId != null
        ? webContents.fromId(details.webContentsId) : null;
      if (wc && !wc.isDestroyed()) paginaActual = wc.getURL();
    } catch {}
    if (details.resourceType === 'mainFrame'
        && !urlsPhishingAceptadas.has(details.url)) {
      const motivo = motivoSospechoso(details.url);
      if (motivo) {
        let wcP = null;
        try {
          wcP = details.webContentsId != null
            ? webContents.fromId(details.webContentsId) : null;
        } catch {}
        // Las páginas internas nunca pasan por aquí (file:), y
        // motivoSospechoso solo mira http/https.
        preguntarPhishing(details.url, motivo, wcP);
        cb({ cancel: true });
        return;
      }
    }
    if (config.bloqueador && details.resourceType !== 'mainFrame' && esAnuncio(details.url, details.referrer, paginaActual)) {
      anunciosBloqueados++;
      cb({ cancel: true });
    } else cb({});
  });

  ses.on('will-download', (_e, item, wcOrigen) => {
    // 1.5.9 (fallo 6): descargar un ejecutable se confirma.
    // «Guardar como…» ya lo eligió Sergio a mano, no se repite.
    const vieneDeGuardarComo = guardarComoPendientes
      .some(g => g.url === item.getURL());
    if (!vieneDeGuardarComo && esEjecutable(item.getFilename())) {
      const duena = BrowserWindow.getFocusedWindow();
      const opciones = {
        type: 'warning', title: 'Descarga de programa',
        message: 'Se va a descargar un programa: '
          + item.getFilename(),
        detail: 'Los programas descargados pueden dañar tu PC. '
          + 'Descárgalo solo si confías en esta página:\n'
          + item.getURL(),
        buttons: ['Cancelar descarga', 'Descargar'],
        defaultId: 0, cancelId: 0,
      };
      const r = duena ? dialog.showMessageBoxSync(duena, opciones)
        : dialog.showMessageBoxSync(opciones);
      if (r !== 1) { item.cancel(); avisar('Descarga cancelada.'); return; }
    }
    // ¿Viene de «Guardar como…» con ruta ya elegida por Sergio?
    guardarComoPendientes = guardarComoPendientes.filter(g => Date.now() - g.fecha < 120000);
    const iPendiente = guardarComoPendientes.findIndex(g => g.url === item.getURL());
    let destino;
    if (iPendiente >= 0) {
      destino = guardarComoPendientes.splice(iPendiente, 1)[0].ruta;
    } else if (config.preguntarDondeGuardar) {
      const duena = BrowserWindow.getFocusedWindow();
      const opciones = {
        title: 'Guardar como',
        defaultPath: nombreUnico(carpetaDescargas(), item.getFilename(), p => fs.existsSync(p)),
        buttonLabel: 'Guardar',
      };
      destino = duena ? dialog.showSaveDialogSync(duena, opciones)
        : dialog.showSaveDialogSync(opciones);
      if (!destino) { item.cancel(); avisar('Descarga cancelada.'); return; }
    } else {
      destino = nombreUnico(carpetaDescargas(), item.getFilename(), p => fs.existsSync(p));
    }
    try { fs.mkdirSync(path.dirname(destino), { recursive: true }); } catch {}
    item.setSavePath(destino);
    const registro = {
      id: siguienteIdDescarga++,
      nombre: path.basename(destino), ruta: destino, url: item.getURL(),
      estado: 'descargando', progreso: 0, fecha: Date.now(),
      incognito: !!esIncognito,
    };
    descargas.unshift(registro);
    // Tope por separado: las de incógnito no echan a las normales.
    let normales = 0, incognitas = 0;
    descargas = descargas.filter(d => d.incognito ? ++incognitas <= 50 : ++normales <= 50);
    guardarDescargas(); // las de incógnito nunca se guardan (ver descargas.js)
    enviarATodas();
    // Como Edge: al empezar una descarga se abre el panel flotante
    // en su ventana, encima de la página y sin robar el foco.
    for (const v of ventanas) {
      if (v.pestanas.some(p => p.view.webContents === wcOrigen) && !v.win.isDestroyed()) {
        mostrarPanelDescargas(v, false);
      }
    }
    item.on('updated', () => {
      const total = item.getTotalBytes();
      registro.progreso = total > 0 ? Math.round(100 * item.getReceivedBytes() / total) : 0;
      enviarATodas();
    });
    item.once('done', (_ev, resultado) => {
      registro.estado = resultado === 'completed' ? 'terminada' : 'fallida';
      registro.progreso = resultado === 'completed' ? 100 : registro.progreso;
      guardarDescargas();
      enviarATodas();
      avisar(resultado === 'completed'
        ? 'Descarga terminada: ' + registro.ruta
        : 'La descarga no se completó.');
    });
  });
}


// 1.4.6: el acceso directo del Escritorio seguía enseñando el logo
// antiguo (caché de iconos de Windows por ruta). Al abrirse por
// primera vez tras actualizar, el navegador recrea los accesos
// directos apuntando al .ico transparente con nombre de versión
// (ruta nunca cacheada) y refresca la caché. Solo Windows y solo
// si está instalado (exe junto al .ico), nunca en portable/dev.
function recrearAccesosDirectosSiToca() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  try {
    const marca = rutaDatos('accesos-directos.json');
    let anterior = '';
    try { anterior = JSON.parse(fs.readFileSync(marca, 'utf8')).version || ''; } catch {}
    if (anterior === VERSION) return;
    const carpetaExe = path.dirname(process.execPath);
    const icoOrigen = [path.join(carpetaExe, 'canary-navegador.ico'),
      path.join(process.resourcesPath || '', 'canary-navegador.ico')]
      .find(r => { try { return fs.existsSync(r); } catch { return false; } });
    if (!icoOrigen) return;
    const icoNombre = 'canary-navegador-' + VERSION + '.ico';
    const icoDestino = path.join(carpetaExe, icoNombre);
    try { fs.copyFileSync(icoOrigen, icoDestino); } catch {}
    const ico = fs.existsSync(icoDestino) ? icoDestino : icoOrigen;
    const ps = [
      "$dest='" + carpetaExe.replace(/'/g, "''") + "'",
      "$ico='" + ico.replace(/'/g, "''") + "'",
      "$shell=New-Object -ComObject WScript.Shell",
      "function Crear($ruta){ if(Test-Path $ruta){Remove-Item -LiteralPath $ruta -Force}; $l=$shell.CreateShortcut($ruta); $l.TargetPath=(Join-Path $dest 'CanaryNavegador.exe'); $l.WorkingDirectory=$dest; $l.Description='Canary Navegador, el navegador de CanaryOS'; $l.IconLocation=$ico+',0'; $l.Save(); (Get-Item -LiteralPath $ruta).LastWriteTime=Get-Date }",
      "$escritorio=[Environment]::GetFolderPath('Desktop')",
      "$inicio=Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'",
      "Crear (Join-Path $escritorio 'Canary Navegador.lnk')",
      "Crear (Join-Path $inicio 'Canary Navegador.lnk')",
      "$anclado=Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar\\Canary Navegador.lnk'",
      "if(Test-Path $anclado){Crear $anclado}",
      "& \"$env:SystemRoot\\System32\\ie4uinit.exe\" -ClearIconCache",
      "& \"$env:SystemRoot\\System32\\ie4uinit.exe\" -show"
    ].join('; ');
    const hijo = spawn('powershell', ['-NoProfile', '-WindowStyle', 'Hidden',
      '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true, stdio: 'ignore' });
    hijo.on('error', () => {});
    fs.writeFileSync(marca, JSON.stringify({ version: VERSION }));
  } catch {}
}

app.whenReady().then(async () => {
  if (!ES_INSTANCIA_PRINCIPAL) return; // la URL ya fue a la ventana abierta
  usoContador = crearContadorActivo(segundosGuardados(cargar('uso.json', null)));
  setInterval(() => { marcarUso(); }, 1000);
  setInterval(guardarUso, 10000);
  // Bloquear/suspender el PC no es usar el navegador.
  powerMonitor.on('lock-screen', () => { sistemaBloqueado = true; marcarUso(); guardarUso(); });
  powerMonitor.on('unlock-screen', () => { sistemaBloqueado = false; marcarUso(); });
  powerMonitor.on('suspend', () => { sistemaBloqueado = true; marcarUso(); guardarUso(); });
  powerMonitor.on('resume', () => { sistemaBloqueado = false; marcarUso(); });
  favoritos = cargarPrivado('favoritos.json', []);
  historial = cargarPrivado('historial.json', []);
  config = Object.assign(config, cargar('config.json', {}));
  config.buscador = 'google'; // 1.4.5: Google como buscador, sin el buscador anterior
  // 0.9.5: claro de fábrica; oscuro solo si Sergio lo eligió.
  if (config.tema !== 'oscuro') config.tema = 'claro';
  limpiarActualizadoViejoLinux();
  // Lista de descargas de sesiones anteriores, como Edge: si el
  // archivo ya no está, el panel lo pinta tachado «Quitados».
  const guardadas = cargarPrivado('descargas.json', []);
  descargas = (Array.isArray(guardadas) ? guardadas : [])
    .filter(d => d && d.nombre && d.ruta)
    .map(d => ({ ...d, incognito: false,
      estado: d.estado === 'descargando' ? 'fallida' : (d.estado || 'fallida') }))
    .slice(0, 50);
  siguienteIdDescarga = descargas.reduce((m, d) => Math.max(m, (d.id || 0) + 1), 1);
  recrearAccesosDirectosSiToca();
  configurarSesion(session.defaultSession, false);

  // 1.5.9 (fallo 5): cada canal IPC valida el remitente. Solo
  // cuentan la interfaz, los paneles flotantes y la página de
  // descargas PROPIA (ruta exacta dentro de la app). Una
  // pestaña web —o un panel.html descargado— no manda nada,
  // aunque el preload fallara: defensa en profundidad.
  const ventanaInterna = sender => {
    if (!sender || sender.isDestroyed()) return null;
    const url = sender.getURL();
    if (!esPaginaInternaExacta(url, __dirname)) return null;
    return [...ventanas].find(v => v.win.webContents === sender
      || (v.vistaDescargas && v.vistaDescargas.webContents === sender)
      || (v.vistaPanel && v.vistaPanel.webContents === sender)
      || v.pestanas.some(p => p.view.webContents === sender
        && url.endsWith('/descargas-pagina.html'))) || null;
  };
  const conVentana = fn => (e, arg) => { const v = ventanaInterna(e.sender); if (v) fn(v, arg); };
  const soloInterno = fn => (e, arg) => { if (ventanaInterna(e.sender)) fn(e, arg); };
  const ventanaDeCualquiera = ventanaInterna;
  ipcMain.on('nueva-pestana', conVentana(v => { ocultarPanelDescargas(v); ocultarPanelFlotante(v); nuevaPestana(v, inicioDe(v)); }));
  ipcMain.on('nueva-ventana', soloInterno(() => crearVentana(INICIO)));
  ipcMain.on('nueva-ventana-incognito', soloInterno(() => crearVentana(null, null, true)));
  ipcMain.on('cerrar-pestana', conVentana((v, id) => cerrarPestana(v, id)));
  ipcMain.on('separar-pestana', conVentana((v, id) => separarPestana(v, id)));
  ipcMain.on('mover-pestana', conVentana((v, datos) => moverPestana(v, datos)));
  ipcMain.on('buscar-actualizacion', soloInterno(() => comprobarActualizacion(false)));
  ipcMain.on('descargar-actualizacion', soloInterno(() => instalarActualizacion()));
  ipcMain.on('instalar-actualizacion', soloInterno(() => instalarActualizacion()));
  ipcMain.on('activar-pestana', conVentana((v, id) => { ocultarPanelDescargas(v); ocultarPanelFlotante(v); v.activaId = id; colocarVistas(v); enviarEstado(v); }));
  ipcMain.on('ir', conVentana((v, texto) => { const a = activa(v); if (a) a.view.webContents.loadURL(normalizar(texto, inicioDe(v), config.buscador)); }));
  ipcMain.on('atras', conVentana(v => { const a = activa(v); if (a) a.view.webContents.navigationHistory.goBack(); }));
  ipcMain.on('adelante', conVentana(v => { const a = activa(v); if (a) a.view.webContents.navigationHistory.goForward(); }));
  ipcMain.on('recargar', conVentana(v => { const a = activa(v); if (a) a.view.webContents.reload(); }));
  ipcMain.on('inicio', conVentana(v => { const a = activa(v); if (a) a.view.webContents.loadURL(inicioDe(v)); }));
  ipcMain.on('alternar-favorito', conVentana(v => {
    const a = activa(v); if (!a) return;
    if (v.incognito) { avisar('En incógnito no se guardan favoritos.'); return; }
    const url = a.view.webContents.getURL();
    if (!url || esInicio(url)) return;
    if (favoritos.some(f => f.url === url)) favoritos = favoritos.filter(f => f.url !== url);
    else favoritos.push({ titulo: a.view.webContents.getTitle() || url, url });
    guardarPrivado('favoritos.json', favoritos); enviarATodas();
  }));
  ipcMain.on('quitar-favorito', soloInterno((_e, url) => {
    favoritos = favoritos.filter(f => f.url !== url);
    guardarPrivado('favoritos.json', favoritos); enviarATodas();
  }));
  ipcMain.on('copiar-diagnostico-actualizacion', soloInterno(() => {
    let log = '';
    try { log = fs.readFileSync(rutaDatos('actualizacion.log'), 'utf8').slice(-4000); } catch {}
    clipboard.writeText('Canary Navegador ' + VERSION + '\n'
      + 'Estado actualización: ' + actualizacion.estado
      + (actualizacion.versionNueva ? ' ' + actualizacion.versionNueva : '') + '\n'
      + (actualizacion.detalle ? 'Motivo: ' + actualizacion.detalle + '\n' : '')
      + log);
    avisar('Diagnóstico de actualización copiado. Pégalo en el chat.');
  }));
  ipcMain.on('abrir-registro-actualizacion', soloInterno(() => {
    registrarActualizacion('registro abierto por Sergio');
    abrirRuta(rutaDatos('actualizacion.log'), false);
  }));
  ipcMain.on('abrir-enlace', conVentana((v, url) => {
    const a = activa(v);
    if (a && /^https?:\/\//i.test(String(url || ''))) {
      a.view.webContents.loadURL(url);
    }
  }));
  ipcMain.on('borrar-historial', soloInterno(() => {
    historial = []; guardarPrivado('historial.json', historial); enviarATodas();
    avisar('Historial borrado.');
  }));
  ipcMain.on('guardar-config', soloInterno((_e, nueva) => {
    if (nueva && typeof nueva === 'object') {
      if (nueva.buscador) config.buscador = 'google';
      if (typeof nueva.bloqueador === 'boolean') config.bloqueador = nueva.bloqueador;
      if (typeof nueva.preguntarDondeGuardar === 'boolean') config.preguntarDondeGuardar = nueva.preguntarDondeGuardar;
      if (typeof nueva.carpetaDescargas === 'string') config.carpetaDescargas = nueva.carpetaDescargas;
      if (typeof nueva.ocultarBotonDescargas === 'boolean') config.ocultarBotonDescargas = nueva.ocultarBotonDescargas;
      if (typeof nueva.actualizacionesAutomaticas === 'boolean') {
        config.actualizacionesAutomaticas = nueva.actualizacionesAutomaticas;
        if (config.actualizacionesAutomaticas) comprobarActualizacion(true);
      }
      if (nueva.tema === 'claro' || nueva.tema === 'oscuro') {
        config.tema = nueva.tema;
        // Interfaz, paneles y página de inicio al momento.
        for (const v of ventanas) {
          try {
            v.win.setBackgroundColor(
              v.incognito || config.tema === 'oscuro' ? '#202124' : '#d7e3f2');
          } catch {}
          for (const pestana of v.pestanas) {
            const wc = pestana.view.webContents;
            if (!pestana.incognito && !wc.isDestroyed()
                && esInicio(wc.getURL())) {
              wc.executeJavaScript(
                "document.body.classList.toggle('oscuro',"
                + (config.tema === 'oscuro') + ')').catch(() => {});
            }
          }
        }
      }
      guardar('config.json', config); enviarATodas();
    }
  }));
  ipcMain.on('borrar-datos', soloInterno(async () => {
    historial = []; guardarPrivado('historial.json', historial);
    try {
      await session.defaultSession.clearCache();
      await session.defaultSession.clearStorageData();
      if (sesionIncognito) {
        await sesionIncognito.clearCache();
        await sesionIncognito.clearStorageData();
      }
    } catch {}
    enviarATodas();
    avisar('Historial, caché y datos de navegación borrados.');
  }));
  ipcMain.on('abrir-descarga', soloInterno(async (_e, ruta) => {
    // Solo archivos que están en la lista de descargas: el
    // puente no es un «abre cualquier ruta del disco».
    const registro = descargas.find(d => d.ruta === ruta);
    if (!registro) { avisar('Esa descarga no está en la lista.'); return; }
    if (!fs.existsSync(ruta)) { avisar('Ese archivo ya no está en el disco (quitado).'); enviarATodas(); return; }
    if (esEjecutable(ruta)) {
      const duena = BrowserWindow.getFocusedWindow();
      const opciones = {
        type: 'warning', title: 'Abrir un programa descargado',
        message: 'Vas a ejecutar: ' + registro.nombre,
        detail: 'Solo ábrelo si sabes de dónde salió y confías '
          + 'en quien te lo dio.',
        buttons: ['No abrir', 'Abrir'],
        defaultId: 0, cancelId: 0,
      };
      const r = duena ? await dialog.showMessageBox(duena, opciones)
        : await dialog.showMessageBox(opciones);
      if (r.response !== 1) return;
    }
    await abrirRuta(ruta, false);
  }));
  ipcMain.on('mostrar-descarga', soloInterno((_e, ruta) => {
    if (!ruta || !descargas.some(d => d.ruta === ruta)) return;
    if (!fs.existsSync(ruta)) { avisar('Ese archivo ya no está en el disco (quitado).'); enviarATodas(); return; }
    // En Linux showItemInFolder no siempre abre nada: abrir la
    // carpeta que contiene el archivo, con fallback xdg-open.
    if (process.platform === 'linux') abrirRuta(path.dirname(ruta), true);
    else shell.showItemInFolder(ruta);
  }));
  ipcMain.on('quitar-descarga', (e, id) => { const v = ventanaDeCualquiera(e.sender); if (!v) return;
    // Quita de la lista (no borra el archivo), como el × de Edge.
    descargas = descargas.filter(d => !(d.id === id && !!d.incognito === !!v.incognito));
    guardarDescargas(); enviarATodas();
  });
  ipcMain.on('limpiar-descargas', e => { const v = ventanaDeCualquiera(e.sender); if (!v) return;
    descargas = descargas.filter(d => !!d.incognito !== !!v.incognito
      || d.estado === 'descargando');
    guardarDescargas(); enviarATodas();
    avisar('Lista de descargas limpia. Los archivos quedan en tu PC.');
  });
  ipcMain.on('reintentar-descarga', (e, id) => { const v = ventanaDeCualquiera(e.sender); if (!v) return;
    const d = descargas.find(x => x.id === id && !!x.incognito === !!v.incognito);
    const a = activa(v);
    if (d && d.url && a) a.view.webContents.downloadURL(d.url);
  });
  ipcMain.on('abrir-carpeta-descargas', soloInterno(async () => {
    const carpeta = carpetaDescargas();
    if (await abrirRuta(carpeta, true)) {
      avisar('Carpeta de descargas: ' + carpeta);
    }
  }));
  ipcMain.on('elegir-carpeta-descargas', async e => {
    const v = ventanaDeCualquiera(e.sender);
    const opciones = {
      title: 'Elige la carpeta donde se guardarán las descargas',
      defaultPath: carpetaDescargas(),
      properties: ['openDirectory', 'createDirectory'],
      buttonLabel: 'Usar esta carpeta',
    };
    const r = v ? await dialog.showOpenDialog(v.win, opciones)
      : await dialog.showOpenDialog(opciones);
    if (!r.canceled && r.filePaths && r.filePaths[0]) {
      config.carpetaDescargas = r.filePaths[0];
      guardar('config.json', config); enviarATodas();
      avisar('Las descargas se guardarán en: ' + carpetaDescargas());
    }
  });
  ipcMain.on('alternar-panel', (e, titulo) => {
    const v = ventanaDeCualquiera(e.sender); if (!v) return;
    if (!['Configuración', 'Historial'].includes(titulo)) return;
    if (v.panelAbierto === titulo) ocultarPanelFlotante(v);
    else mostrarPanelFlotante(v, titulo);
  });
  ipcMain.on('cerrar-panel', e => {
    const v = ventanaDeCualquiera(e.sender); if (v) ocultarPanelFlotante(v);
  });
  ipcMain.on('alto-panel-flotante', (e, alto) => {
    const v = ventanaDeCualquiera(e.sender); if (!v) return;
    v.altoPanelFlotante = Math.max(160, Math.min(620, Number(alto) || 420));
    colocarVistas(v);
  });
  ipcMain.on('abrir-pagina-descargas', e => {
    const v = ventanaDeCualquiera(e.sender); if (!v) return;
    ocultarPanelDescargas(v);
    const pagina = 'file://' + path.join(__dirname, 'descargas-pagina.html').replace(/\\/g, '/');
    const a = activa(v);
    if (a && a.view.webContents.getURL() === pagina) return;
    nuevaPestana(v, pagina);
  });
  ipcMain.on('configuracion-descargas', e => {
    const v = ventanaDeCualquiera(e.sender); if (!v) return;
    mostrarPanelFlotante(v, 'Configuración');
  });
  ipcMain.on('alternar-panel-descargas', e => {
    const v = ventanaDeCualquiera(e.sender); if (!v) return;
    if (v.descargasAbierto) ocultarPanelDescargas(v);
    else mostrarPanelDescargas(v, true);
  });
  ipcMain.on('cerrar-panel-descargas', e => {
    const v = ventanaDeCualquiera(e.sender); if (v) ocultarPanelDescargas(v);
  });
  ipcMain.on('alto-panel-descargas', (e, alto) => {
    const v = ventanaDeCualquiera(e.sender); if (!v) return;
    v.altoDescargas = Math.max(160, Math.min(460, Number(alto) || 340));
    colocarVistas(v);
  });
  ipcMain.on('pedir-estado', e => {
    const v = ventanaDeCualquiera(e.sender); if (v) enviarEstado(v);
  });

  // Antes de abrir la primera pestaña: limpieza única de la
  // sesión de YouTube marcada por 1.5.1-1.5.3 (con tope de
  // espera para no colgar el arranque si algo tarda).
  await Promise.race([limpiarYoutubeUnaVez(),
    new Promise(r => setTimeout(r, 15000))]);
  crearVentana(URL_ARRANQUE || INICIO);
  // Avisar flotante de que la actualización quedó instalada.
  const marca = cargar('actualizacion-instalada.json', null);
  const ultima = cargar('ultima-version.json', null);
  if ((marca && marca.version === VERSION)
      || (ultima && ultima.version && ultima.version !== VERSION)) {
    setTimeout(() => avisar('Actualización instalada: Canary Navegador ' + VERSION), 1200);
  }
  guardar('ultima-version.json', { version: VERSION });
  if (marca) { try { fs.rmSync(rutaDatos('actualizacion-instalada.json'), { force: true }); } catch {} }
  // Actualización en segundo plano: comprobar (y descargar si hay
  // versión nueva) poco después de arrancar y cada 30 minutos,
  // sin abrir GitHub ni molestar. Solo avisa cuando está lista.
  if (config.actualizacionesAutomaticas) {
    setTimeout(() => comprobarActualizacion(true), 8000);
  }
  setInterval(() => {
    if (config.actualizacionesAutomaticas) comprobarActualizacion(true);
  }, 30 * 60 * 1000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) crearVentana(INICIO); });
});

// 1.5.9 (fallo 6): certificado no válido = no se abre, y se
// explica. Nunca se continúa como si nada.
let ultimoAvisoCertificado = 0;
app.on('certificate-error', (evento, _wc, url, error, _cert, callback) => {
  evento.preventDefault();
  callback(false);
  const ahora = Date.now();
  if (ahora - ultimoAvisoCertificado > 10000) {
    ultimoAvisoCertificado = ahora;
    avisar('Página no abierta: su certificado de seguridad no '
      + 'es válido (' + error + '). Puede ser una imitación.');
  }
  registrarActualizacion('certificado rechazado: ' + url + ' ' + error);
});
app.on('before-quit', guardarUso);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
