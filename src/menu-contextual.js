// Linux 1.0.8 / Windows 1.5.5 (Sergio, 24-12-2026): clic derecho
// en una imagen abria una ventana de incognito y habia que dejar
// el boton presionado para que no saliera. Causa: params.x/y del
// evento context-menu son relativos a la vista web (WebContentsView),
// que empieza debajo de la barra (92 px), pero Menu.popup() espera
// coordenadas de la ventana. El menu salia 92 px por encima del
// cursor y al soltar el boton caia sobre una opcion de abajo
// («Abrir enlace en una ventana de incognito» / «Nueva ventana de
// incognito»), activandola sin querer. Sumando el alto de la barra
// el menu sale justo donde se pulsa y soltar no activa nada: solo
// activa un clic posterior sobre la opcion elegida.
function posicionMenuContextual(params, altoBarra, desdeVista) {
  const x = Math.max(0, Math.round((params && params.x) || 0));
  const y = Math.max(0, Math.round((params && params.y) || 0)
    + (desdeVista ? (altoBarra || 0) : 0));
  return { x, y };
}
module.exports = { posicionMenuContextual };
