// Ayudas puras para descargas y «Guardar como» (probables sin Electron).
const path = require('path');

function nombreDesdeUrl(url, defecto = 'descarga') {
  try {
    const u = new URL(url);
    if (u.protocol === 'data:' || u.protocol === 'blob:') return defecto;
    let nombre = decodeURIComponent(path.posix.basename(u.pathname) || '');
    nombre = nombre.replace(/[\\/:*?"<>|]/g, '_').trim();
    if (nombre && nombre !== '.' && nombre !== '..') return nombre;
  } catch {}
  return defecto;
}

function nombreUnico(carpeta, nombre, existe) {
  const limpio = String(nombre || 'descarga').replace(/[\\/:*?"<>|]/g, '_') || 'descarga';
  let destino = path.join(carpeta, limpio);
  if (!existe(destino)) return destino;
  const ext = path.extname(limpio);
  const base = path.basename(limpio, ext);
  for (let n = 1; ; n++) {
    destino = path.join(carpeta, `${base} (${n})${ext}`);
    if (!existe(destino)) return destino;
  }
}

// Estado que se pinta en el panel estilo Edge: una descarga terminada
// cuyo archivo ya no está en el disco (movido o borrado, como las
// partes que Sergio une y quita) se muestra tachada como «Quitados».
function estadoVisualDescarga(registro, existeArchivo) {
  if (!registro) return 'fallida';
  if (registro.estado === 'terminada' && registro.ruta && !existeArchivo(registro.ruta)) {
    return 'quitado';
  }
  return registro.estado || 'fallida';
}

// Buscador del panel de descargas: filtra por nombre sin acentos.
function filtrarDescargas(items, texto) {
  const lista = Array.isArray(items) ? items : [];
  const q = String(texto || '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!q) return lista;
  return lista.filter(d => String((d && d.nombre) || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
}

// Lo que se guarda en descargas.json: nunca las de incógnito, y una
// descarga a medias al cerrar queda como no completada.
function descargasParaGuardar(items) {
  return (Array.isArray(items) ? items : [])
    .filter(d => d && !d.incognito)
    .slice(0, 50)
    .map(d => ({
      id: d.id, nombre: d.nombre, ruta: d.ruta, url: d.url || '',
      estado: d.estado === 'descargando' ? 'fallida' : d.estado,
      progreso: d.estado === 'terminada' ? 100 : (d.progreso || 0),
      fecha: d.fecha || 0,
    }));
}

// Carpeta de descargas real (0.9.5). Antes se fiaba solo de
// app.getPath('downloads'): en CanaryOS, si XDG no está configurado
// o la carpeta no existe aún, eso puede apuntar a un sitio que no
// es la Descargas de Sergio y «abrir carpeta» no hacía nada.
// Orden: carpeta elegida por Sergio; en Linux, la de XDG
// (user-dirs.dirs), ~/Descargas si existe, la que diga Electron y
// por último ~/Descargas (main.js la crea si falta). En Windows,
// la de Electron y ~/Downloads. Devuelve también si es elegida,
// para que Configuración lo diga claro.
function resolverCarpetaDescargas(opciones) {
  const o = opciones || {};
  const existe = typeof o.existe === 'function' ? o.existe : () => false;
  const elegida = typeof o.elegida === 'string' ? o.elegida.trim() : '';
  if (elegida) return { ruta: elegida, personalizada: true };
  const home = o.home || '';
  const candidatos = [];
  if (o.plataforma === 'linux') {
    if (o.xdgDescargas) candidatos.push(o.xdgDescargas);
    if (home && existe(path.join(home, 'Descargas'))) {
      candidatos.push(path.join(home, 'Descargas'));
    }
    if (o.descargasSistema) candidatos.push(o.descargasSistema);
    if (home) candidatos.push(path.join(home, 'Descargas'));
  } else {
    if (o.descargasSistema) candidatos.push(o.descargasSistema);
    if (home) candidatos.push(path.join(home, 'Downloads'));
  }
  const ruta = candidatos.find(c => c && c !== home) || home || '.';
  return { ruta, personalizada: false };
}

module.exports = {
  nombreDesdeUrl, nombreUnico, estadoVisualDescarga,
  filtrarDescargas, descargasParaGuardar, resolverCarpetaDescargas,
};
