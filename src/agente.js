// Agente de usuario estilo 1.5.0 en TODO (1.5.4 Windows /
// 1.0.4 Linux). Decisión de Sergio: prioridad vídeos.
//
// Historia: hasta 1.5.0 el UA era el de Electron sin «Electron/…»
// pero con el token «canary-navegador/<versión>» antes de Chrome/,
// y YouTube funcionaba. En 1.5.1 se pasó a Chrome puro (sin token)
// porque WhatsApp Web rechazaba el token como navegador viejo, y
// desde 1.5.1 YouTube se corta con «Se ha producido un error» en
// el corte de anuncio (1.5.2 y 1.5.3 quitaron red/códecs/seek y
// la inyección de script en YouTube y siguió fallando: el único
// delta que quedaba frente a 1.5.0 era el UA). Hipótesis: como
// Chrome puro, YouTube sirve una inserción publicitaria tipo
// Chrome que Electron (sin Widevine ni marca Google Chrome en
// userAgentData) no completa en el midroll; con token canary lo
// trataba como navegador desconocido y funcionaba.
//
// Arreglo: volver al UA anterior en todo, pestañas y sesión,
// aunque WhatsApp Web pueda volver a rechazarlo. Nada de UA por
// destino ni excepción WhatsApp.

function sistemaDe(plataforma) {
  return plataforma === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : plataforma === 'linux'
      ? 'X11; Linux x86_64'
      : 'Windows NT 10.0; Win64; x64';
}

// Estilo 1.5.0: token canary-navegador/<versión> antes de Chrome/,
// sin Electron. Es el UA global, en pestañas y sesión.
function agenteCanary(versionChrome, plataforma, versionCanary) {
  const chrome = String(versionChrome || '134.0.0.0');
  // 1.5.9: token sin versión. Antes «canary-navegador/1.5.8»
  // permitía perfilar a cada usuario por versión exacta
  // (fallo 10); el token a secas conserva el trato de
  // navegador desconocido que hacía funcionar YouTube.
  void versionCanary;
  return 'Mozilla/5.0 (' + sistemaDe(plataforma) + ') AppleWebKit/537.36 '
    + '(KHTML, like Gecko) canary-navegador'
    + ' Chrome/' + chrome + ' Safari/537.36';
}

// Chrome puro de 1.5.1 (el que hacía entrar WhatsApp Web y cortaba
// YouTube). Ya no se usa en la app; queda solo como referencia
// para los tests de las versiones anteriores.
function agenteChrome(versionChrome, plataforma) {
  const chrome = String(versionChrome || '134.0.0.0');
  return 'Mozilla/5.0 (' + sistemaDe(plataforma) + ') AppleWebKit/537.36 '
    + '(KHTML, like Gecko) Chrome/' + chrome + ' Safari/537.36';
}

module.exports = { agenteCanary, agenteChrome };
