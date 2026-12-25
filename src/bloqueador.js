// Bloqueador de anuncios propio de Canary Navegador.
// Lista corta y mantenible de dominios de publicidad/rastreo conocidos.
// No bloquea el contenido principal de la página ni googlevideo.com
// (ahí va el vídeo de YouTube); los anuncios dentro del reproductor de
// YouTube se tratan en la página (ocultar y pulsar «Saltar anuncio»).
const DOMINIOS_ANUNCIOS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
  'google-analytics.com', 'googletagmanager.com', 'googletagservices.com',
  'adservice.google.com', 'pagead2.googlesyndication.com',
  'amazon-adsystem.com', 'taboola.com', 'outbrain.com', 'criteo.com',
  'criteo.net', 'scorecardresearch.com', 'quantserve.com',
  'advertising.com', 'adnxs.com', 'adsrvr.org', 'rubiconproject.com',
  'pubmatic.com', 'openx.net', 'smartadserver.com', 'yieldmo.com',
  'moatads.com', 'adsafeprotected.com', 'casalemedia.com',
  'bidswitch.net', 'sharethrough.com', 'teads.tv', 'spotxchange.com',
  'springserve.com', 'connatix.com', 'mgid.com', 'revcontent.com',
  'facebook.net', 'connect.facebook.net', 'analytics.twitter.com',
  'bat.bing.com', 'clarity.ms', 'hotjar.com', 'fullstory.com',
  'mixpanel.com', 'segment.io', 'amplitude.com', 'mc.yandex.ru',
  'adform.net', 'adroll.com', 'demdex.net', 'everesttech.net',
  'krxd.net', 'bluekai.com', 'exelator.com', 'turn.com',
];

function esYouTube(valor) {
  try {
    return /(^|\.)youtube(-nocookie)?\.com$/i
      .test(new URL(valor || '').hostname);
  } catch { return false; }
}

function esAnuncio(url, referrer, paginaActual) {
  // Ninja (0.9.6, Sergio): en YouTube no se corta NADA de red.
  // Cortar dominios de anuncios desde youtube.com es justo lo
  // que YouTube detecta (peticiones fallidas) y responde con
  // retraso/cartel. El anuncio se trata dentro de la pagina.
  // 1.5.2: el referrer no siempre viene (subframes, service
  // worker, peticiones del reproductor): si la pestaña que pide
  // está en YouTube, no se corta nada aunque falte el referrer.
  // Cortar esas peticiones dejaba el vídeo en «Se ha producido
  // un error» (foto de Sergio, 23-12-2026).
  if (esYouTube(referrer) || esYouTube(paginaActual)) return false;
  try {
    const destino = new URL(url || '');
    if (/(^|\.)(youtube(-nocookie)?\.com|googlevideo\.com|ytimg\.com|ggpht\.com)$/i
      .test(destino.hostname)) return false;
  } catch {}
  let u;
  try { u = new URL(url); } catch { return false; }
  const host = u.hostname.toLowerCase();
  if (DOMINIOS_ANUNCIOS.some(d => host === d || host.endsWith('.' + d))) return true;
  // 0.9.5: NO se cortan rutas del propio youtube.com (pagead,
  // api/stats/ads, get_midroll_info): eso es lo que YouTube
  // detecta como bloqueador y responde con retraso/cartel, y
  // puede dejar el reproductor esperando. El reproductor y
  // googlevideo.com no se tocan nunca; el anuncio dentro del
  // vídeo se salta/silencia en la página (script ligero abajo).
  return false;
}

// Script que se inyecta en cada página (menos YouTube): oculta
// huecos de anuncios habituales.
// 1.5.3 (Windows, foto de Sergio 23-12-2026: el vídeo seguía
// cortándose con «Se ha producido un error» hacia el 0:44, en el
// corte de anuncio): en YouTube ya NO se toca NADA. La 1.5.2 ya
// no cortaba red ni códecs ni calidad ni buscaba el final del
// anuncio, pero el script seguía dentro del reproductor
// silenciando el anuncio, pulsando «Saltar» solo y ocultando
// capas de anuncio: eso es justo la manipulación que YouTube
// detecta y responde dejando el reproductor en error en el
// corte publicitario. Prioridad de Sergio: que el vídeo se vea.
// En YouTube los anuncios pasan como en Chrome, con su sonido y
// su botón Saltar para pulsarlo a mano. Fuera de YouTube el
// bloqueador sigue igual (red + ocultar huecos).
const SCRIPT_PAGINA = `
(function(){
  if (/(^|\\.)youtube(-nocookie)?\\.com$/.test(location.hostname)) return;
  if (window.__canaryBloqueador) return; window.__canaryBloqueador = true;
  var css = document.createElement('style');
  css.textContent = [
    'ins.adsbygoogle,.adsbygoogle,iframe[src*="doubleclick"],iframe[src*="googlesyndication"]',
    ',[id^="google_ads_"],[class*="taboola"],[id*="taboola"],[class*="outbrain"],[id*="outbrain"]',
    '',
    '{display:none !important;}'
  ].join('');
  (document.head || document.documentElement).appendChild(css);
})();`;

module.exports = { DOMINIOS_ANUNCIOS, esAnuncio, esYouTube, SCRIPT_PAGINA };
