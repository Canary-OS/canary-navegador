const { contextBridge, ipcRenderer } = require('electron');
// 1.5.9 (fallo 5): en pestañas web NO se expone nada, y en
// archivos locales tampoco salvo que sean EXACTAMENTE las
// páginas internas de esta app. Antes bastaba que un HTML
// descargado se llamara panel.html para obtener toda la API.
// La carpeta src/ de la app llega por additionalArguments
// (--canary-src=...) desde main.js; sin ella, no hay puente.
// Esta comprobación duplica esPaginaInternaExacta de
// seguridad.js porque el preload en sandbox no puede cargar
// módulos locales; los tests vigilan que sigan coincidiendo.
function normalizarRuta(ruta) {
  let r = String(ruta || '');
  try { r = decodeURIComponent(r); } catch {}
  r = r.replace(/\\/g, '/').replace(/^file:\/+/i, '/')
    .replace(/^\/([a-zA-Z]:\/)/, '$1').split(/[?#]/)[0];
  const esWindows = /^[a-zA-Z]:\//.test(r);
  const partes = [];
  for (const trozo of r.split('/')) {
    if (!trozo || trozo === '.') continue;
    if (trozo === '..') partes.pop();
    else partes.push(trozo);
  }
  return (esWindows ? '' : '/') + partes.join('/');
}
const argSrc = (process.argv || [])
  .find(a => String(a).startsWith('--canary-src='));
let dirApp = argSrc ? String(argSrc).slice('--canary-src='.length) : '';
try { dirApp = decodeURIComponent(dirApp); } catch {} // 1.5.10: viaja codificada (espacios)
const PAGINAS_PUENTE = ['interfaz.html', 'panel.html',
  'descargas.html', 'descargas-pagina.html'];
const esInterna = (() => {
  if (location.protocol !== 'file:' || !dirApp) return false;
  const ruta = normalizarRuta(location.href);
  const base = normalizarRuta(dirApp);
  const esWindows = /^[a-zA-Z]:\//.test(base);
  const cmp = t => (esWindows ? t.toLowerCase() : t);
  return PAGINAS_PUENTE.some(pag => cmp(ruta) === cmp(base + '/' + pag));
})();
if (esInterna) {
contextBridge.exposeInMainWorld('canary', {
  nuevaPestana: () => ipcRenderer.send('nueva-pestana'),
  nuevaVentana: () => ipcRenderer.send('nueva-ventana'),
  nuevaVentanaIncognito: () => ipcRenderer.send('nueva-ventana-incognito'),
  cerrarPestana: id => ipcRenderer.send('cerrar-pestana', id),
  separarPestana: id => ipcRenderer.send('separar-pestana', id),
  moverPestana: (id, antesDeId) => ipcRenderer.send('mover-pestana', { id, antesDeId }),
  buscarActualizacion: () => ipcRenderer.send('buscar-actualizacion'),
  descargarActualizacion: () => ipcRenderer.send('descargar-actualizacion'),
  instalarActualizacion: () => ipcRenderer.send('instalar-actualizacion'),
  activarPestana: id => ipcRenderer.send('activar-pestana', id),
  ir: texto => ipcRenderer.send('ir', texto),
  atras: () => ipcRenderer.send('atras'),
  adelante: () => ipcRenderer.send('adelante'),
  recargar: () => ipcRenderer.send('recargar'),
  inicio: () => ipcRenderer.send('inicio'),
  alternarFavorito: () => ipcRenderer.send('alternar-favorito'),
  quitarFavorito: url => ipcRenderer.send('quitar-favorito', url),
  copiarDiagnosticoActualizacion: () => ipcRenderer.send('copiar-diagnostico-actualizacion'),
  abrirRegistroActualizacion: () => ipcRenderer.send('abrir-registro-actualizacion'),
  abrirEnlace: url => ipcRenderer.send('abrir-enlace', url),
  borrarHistorial: () => ipcRenderer.send('borrar-historial'),
  guardarConfig: cfg => ipcRenderer.send('guardar-config', cfg),
  borrarDatos: () => ipcRenderer.send('borrar-datos'),
  abrirDescarga: ruta => ipcRenderer.send('abrir-descarga', ruta),
  mostrarDescarga: ruta => ipcRenderer.send('mostrar-descarga', ruta),
  quitarDescarga: id => ipcRenderer.send('quitar-descarga', id),
  limpiarDescargas: () => ipcRenderer.send('limpiar-descargas'),
  reintentarDescarga: id => ipcRenderer.send('reintentar-descarga', id),
  abrirCarpetaDescargas: () => ipcRenderer.send('abrir-carpeta-descargas'),
  elegirCarpetaDescargas: () => ipcRenderer.send('elegir-carpeta-descargas'),
  alternarPanel: titulo => ipcRenderer.send('alternar-panel', titulo),
  cerrarPanel: () => ipcRenderer.send('cerrar-panel'),
  altoPanelFlotante: alto => ipcRenderer.send('alto-panel-flotante', alto),
  alternarPanelDescargas: () => ipcRenderer.send('alternar-panel-descargas'),
  cerrarPanelDescargas: () => ipcRenderer.send('cerrar-panel-descargas'),
  altoPanelDescargas: alto => ipcRenderer.send('alto-panel-descargas', alto),
  abrirPaginaDescargas: () => ipcRenderer.send('abrir-pagina-descargas'),
  configuracionDescargas: () => ipcRenderer.send('configuracion-descargas'),
  pedirEstado: () => ipcRenderer.send('pedir-estado'),
  alEstado: cb => ipcRenderer.on('estado', (_e, datos) => cb(datos)),
  alAviso: cb => ipcRenderer.on('aviso', (_e, texto) => cb(texto)),
});
}
