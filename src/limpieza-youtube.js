// Limpieza única de la sesión de YouTube al actualizar a
// 1.5.4 (Windows) / 1.0.4 (Linux), código compartido.
//
// Durante 1.5.1-1.5.3 el navegador se presentó a YouTube como
// Chrome puro y el vídeo se cortaba en el anuncio; la sesión y
// las cookies pudieron quedar marcadas por esa etapa. Al primer
// arranque de la versión nueva se borran cookies, caché y
// almacenamiento SOLO de estos dominios (y subdominios), una sola
// vez: queda una marca en userData para no repetirlo ni cerrar
// sesión en cada arranque. No se toca el resto del perfil
// (favoritos, historial ni otros sitios). Ojo: puede pedir
// iniciar sesión en YouTube otra vez.

const DOMINIOS_LIMPIEZA_YOUTUBE = [
  'youtube.com',
  'googlevideo.com',
  'ytimg.com',
  'ggpht.com',
];

const MARCA_LIMPIEZA_YOUTUBE = 'limpieza-youtube-154.json';

// ¿Este host (o dominio de cookie, con o sin punto inicial) es de
// los que se limpian? Subdominios incluidos; «notyoutube.com» no.
function esDominioLimpieza(host) {
  const h = String(host || '').toLowerCase().replace(/^\.+/, '');
  return DOMINIOS_LIMPIEZA_YOUTUBE.some(d => h === d || h.endsWith('.' + d));
}

// Orígenes conocidos a limpiar (caché/storage por origen). Los
// subdominios reales que aparezcan en las cookies se añaden en
// main.js a partir de los dominios de cookie encontrados.
function origenesLimpieza() {
  const origenes = [];
  for (const d of DOMINIOS_LIMPIEZA_YOUTUBE) {
    origenes.push('https://' + d, 'https://www.' + d);
  }
  origenes.push(
    'https://m.youtube.com',
    'https://music.youtube.com',
    'https://studio.youtube.com',
    'https://i.ytimg.com',
    'https://s.ytimg.com',
    'https://yt3.ggpht.com',
  );
  return [...new Set(origenes)];
}

// ¿Toca limpiar? Solo si la marca no dice que ya se hizo.
function debeLimpiarYoutube(marca) {
  return !(marca && marca.hecha);
}

module.exports = {
  DOMINIOS_LIMPIEZA_YOUTUBE,
  MARCA_LIMPIEZA_YOUTUBE,
  esDominioLimpieza,
  origenesLimpieza,
  debeLimpiarYoutube,
};
