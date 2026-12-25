// Descompresor ZIP propio (store + deflate) para la actualización.
// Antes se dependía de Expand-Archive/tar.exe y de borrar la carpeta
// «extraido» anterior: si Windows/Defender tenía bloqueado algún
// archivo de la extracción vieja, todo fallaba y solo salía el
// cartel de error (le pasó a Sergio en 1.4.2 -> 1.4.3). Ahora se
// extrae con Node a una carpeta nueva por intento, sin borrar nada
// viejo y verificando el CRC32 de cada archivo.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');

const TABLA_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf, crc = 0xffffffff) {
  let c = crc;
  for (let i = 0; i < buf.length; i++) {
    c = TABLA_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return c;
}

// Lee el directorio central del ZIP (sin cargar el ZIP entero).
function leerDirectorio(rutaZip) {
  const fd = fs.openSync(rutaZip, 'r');
  try {
    const tam = fs.fstatSync(fd).size;
    const colaTam = Math.min(tam, 65557);
    const cola = Buffer.alloc(colaTam);
    fs.readSync(fd, cola, 0, colaTam, tam - colaTam);
    let eocd = -1;
    for (let i = colaTam - 22; i >= 0; i--) {
      if (cola.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('ZIP sin directorio final (descarga incompleta)');
    const total = cola.readUInt16LE(eocd + 10);
    const tamDir = cola.readUInt32LE(eocd + 12);
    const offDir = cola.readUInt32LE(eocd + 16);
    if (total === 0xffff || offDir === 0xffffffff) throw new Error('ZIP64 no soportado');
    const dir = Buffer.alloc(tamDir);
    fs.readSync(fd, dir, 0, tamDir, offDir);
    const entradas = [];
    let p = 0;
    for (let i = 0; i < total; i++) {
      if (dir.readUInt32LE(p) !== 0x02014b50) throw new Error('directorio ZIP corrupto');
      const metodo = dir.readUInt16LE(p + 10);
      const crc = dir.readUInt32LE(p + 16);
      const tamComp = dir.readUInt32LE(p + 20);
      const tamReal = dir.readUInt32LE(p + 24);
      const largoNombre = dir.readUInt16LE(p + 28);
      const largoExtra = dir.readUInt16LE(p + 30);
      const largoComentario = dir.readUInt16LE(p + 32);
      const offLocal = dir.readUInt32LE(p + 42);
      const nombre = dir.toString('utf8', p + 46, p + 46 + largoNombre);
      entradas.push({ nombre, metodo, crc, tamComp, tamReal, offLocal });
      p += 46 + largoNombre + largoExtra + largoComentario;
    }
    return entradas;
  } finally { fs.closeSync(fd); }
}

async function descomprimirZip(rutaZip, destino) {
  const entradas = leerDirectorio(rutaZip);
  const base = path.resolve(destino);
  fs.mkdirSync(base, { recursive: true });
  let archivos = 0;
  for (const e of entradas) {
    const nombre = e.nombre.replace(/\\/g, '/');
    if (!nombre || nombre.endsWith('/')) continue; // carpetas
    const salida = path.resolve(base, nombre);
    if (salida !== base && !salida.startsWith(base + path.sep)) {
      throw new Error('ruta fuera de destino en ZIP: ' + nombre);
    }
    if (e.metodo !== 0 && e.metodo !== 8) {
      throw new Error('método ZIP no soportado (' + e.metodo + ') en ' + nombre);
    }
    // Cabecera local: el dato empieza tras nombre+extra locales.
    const fd = fs.openSync(rutaZip, 'r');
    let inicioDatos;
    try {
      const cab = Buffer.alloc(30);
      fs.readSync(fd, cab, 0, 30, e.offLocal);
      if (cab.readUInt32LE(0) !== 0x04034b50) throw new Error('cabecera local corrupta en ' + nombre);
      inicioDatos = e.offLocal + 30 + cab.readUInt16LE(26) + cab.readUInt16LE(28);
    } finally { fs.closeSync(fd); }
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    let crc = 0xffffffff;
    let escritos = 0;
    const contador = new Transform({
      transform(trozo, _enc, cb) {
        crc = crc32(trozo, crc);
        escritos += trozo.length;
        cb(null, trozo);
      },
    });
    const lectura = fs.createReadStream(rutaZip, {
      start: inicioDatos, end: inicioDatos + e.tamComp - 1,
    });
    const escritura = fs.createWriteStream(salida);
    if (e.metodo === 8) await pipeline(lectura, zlib.createInflateRaw(), contador, escritura);
    else await pipeline(lectura, contador, escritura);
    if (escritos !== e.tamReal) {
      throw new Error('tamaño descomprimido mal en ' + nombre + ': ' + escritos + ' de ' + e.tamReal);
    }
    if (((crc ^ 0xffffffff) >>> 0) !== e.crc) {
      throw new Error('CRC no coincide en ' + nombre);
    }
    archivos++;
  }
  if (!archivos) throw new Error('ZIP sin archivos');
  return archivos;
}

module.exports = { descomprimirZip, leerDirectorio, crc32 };
