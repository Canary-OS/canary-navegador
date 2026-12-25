// Pantalla completa (1.4.8, fallo reportado por Sergio): al poner
// un vídeo/página a pantalla grande, la barra de arriba (pestañas
// y dirección) seguía visible sobre YouTube. La vista web siempre
// se colocaba dejando el alto de la barra; ahora en pantalla
// completa ocupa toda la ventana y la barra solo reaparece si el
// ratón toca el borde superior.
const ALTO_BARRA = 92;
const ZONA_REVELADO = 6; // px desde el borde superior

// Alto que hay que reservar arriba para la barra: 0 en pantalla
// completa (vídeo HTML o F11) salvo que el ratón la haya revelado.
function altoBarraEfectivo({ htmlCompleta, ventanaCompleta, barraRevelada }) {
  if ((htmlCompleta || ventanaCompleta) && !barraRevelada) return 0;
  return ALTO_BARRA;
}

function enPantallaCompleta({ htmlCompleta, ventanaCompleta }) {
  return !!(htmlCompleta || ventanaCompleta);
}

// ¿Está el cursor pegado al borde superior de la ventana?
function cursorEnBordeSuperior(cursor, limites) {
  if (!cursor || !limites) return false;
  return cursor.x >= limites.x && cursor.x < limites.x + limites.width
    && cursor.y - limites.y >= 0 && cursor.y - limites.y <= ZONA_REVELADO;
}

// ¿Salió el cursor de la barra revelada? (para volver a ocultarla)
function cursorFueraDeBarra(cursor, limites) {
  if (!cursor || !limites) return true;
  const dentroX = cursor.x >= limites.x && cursor.x < limites.x + limites.width;
  return !dentroX || cursor.y - limites.y > ALTO_BARRA + 10
    || cursor.y - limites.y < 0;
}

// Qué hacer con una tecla en pantalla completa:
// - F11 alterna la pantalla completa de ventana (salvo si el
//   vídeo ya está en pantalla completa HTML: ahí manda el vídeo).
// - Esc sale de la de ventana (F11). En HTML no se toca: Chromium
//   ya sale solo y bloquear la tecla impediría salir.
function accionTecla(tecla, { htmlCompleta, ventanaCompleta }) {
  if (tecla === 'F11') return htmlCompleta ? null : 'alternar-ventana';
  if (tecla === 'Escape' && ventanaCompleta && !htmlCompleta) return 'salir-ventana';
  return null;
}

module.exports = {
  ALTO_BARRA, ZONA_REVELADO, altoBarraEfectivo, enPantallaCompleta,
  cursorEnBordeSuperior, cursorFueraDeBarra, accionTecla,
};
