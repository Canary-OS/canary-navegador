// Iconos SVG propios de Canary Navegador (1.0.6 Linux / paridad Windows).
// Sustituyen a los emojis: CanaryOS no trae fuente de emoji y salian
// cuadraditos vacios (tofu). Estos SVG se ven igual en cualquier sistema.
(function () {
  var P = {
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cronometro: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6M12 2v3"/>',
    estrella: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/>',
    papelera: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    gafas: '<path d="M3 9h18l-1.2 5.2A3 3 0 0 1 16.9 17h-1.4a3 3 0 0 1-2.7-1.8L12 13l-.8 2.2A3 3 0 0 1 8.5 17H7.1a3 3 0 0 1-2.9-2.8z"/>',
    actualizar: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    descargar: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    carpeta: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    lupa: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
    imagen: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M3 17l5-5 4 4 3-3 6 6"/>',
    musica: '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
    paquete: '<path d="M12 3l8 4v10l-8 4-8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
    libro: '<path d="M5 4h13a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5z"/><path d="M5 4v16M9 8h6"/>',
    documento: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
    engranaje: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
    portapapeles: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4a3 3 0 0 1 6 0M9 11h6M9 15h6"/>',
    casa: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5"/>',
    atras: '<path d="M15 5l-7 7 7 7"/>',
    adelante: '<path d="M9 5l7 7-7 7"/>'
  };
  function icono(nombre, tam) {
    if (nombre === 'corazones') {
      return '<svg class="ic" width="' + (tam || 16) + '" height="' + (tam || 16) + '" viewBox="0 0 24 24" aria-hidden="true">'
        + '<path fill="#2f7fd0" d="M8.5 20s-5-3.2-5-7a2.8 2.8 0 0 1 5-1.7A2.8 2.8 0 0 1 13.5 13c0 3.8-5 7-5 7z"/>'
        + '<path fill="#f5c400" d="M16.5 20s-5-3.2-5-7a2.8 2.8 0 0 1 5-1.7A2.8 2.8 0 0 1 21.5 13c0 3.8-5 7-5 7z" transform="translate(-1 0)"/></svg>';
    }
    var relleno = nombre === 'estrella-llena';
    var trazo = relleno ? P.estrella : (P[nombre] || P.documento);
    return '<svg class="ic" width="' + (tam || 16) + '" height="' + (tam || 16) + '" viewBox="0 0 24 24" fill="'
      + (relleno ? '#f5c400' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + trazo + '</svg>';
  }
  window.icono = icono;
  var estilo = document.createElement('style');
  estilo.textContent = '.ic{vertical-align:-3px;flex:none}';
  document.head.appendChild(estilo);
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-icono]').forEach(function (el) {
      el.innerHTML = icono(el.getAttribute('data-icono'), el.getAttribute('data-tam') || 16);
    });
  });
})();
