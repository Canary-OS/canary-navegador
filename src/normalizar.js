// Misma lógica que el Canary Navegador de CanaryOS Lite,
// con Google como buscador.
// Si Sergio escribe un dominio (google.com, facebook.com,
// www.youtube.com, localhost:8096, 192.168.1.10:8096...) va
// directo a esa página; solo busca si no parece una dirección.
const BUSCADORES = {
  google: 'https://www.google.com/search?q=',
};
const BUSCADOR = BUSCADORES.google;
function esDireccion(t) {
  if (/\s/.test(t)) return false;
  if (/^localhost(:\d{1,5})?([/?#].*)?$/i.test(t)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?([/?#].*)?$/.test(t)) return true;
  // dominio.tld con ruta/puerto opcionales; TLD de letras (>=2)
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(:\d{1,5})?([/?#].*)?$/i.test(t);
}
function normalizar(texto, inicio, buscador) {
  const t = String(texto || '').trim();
  if (!t) return inicio;
  if (/^(https?|file|about):/i.test(t)) return t;
  if (t.startsWith('//')) return 'https:' + t;
  if (esDireccion(t)) {
    const local = /^(localhost|\d{1,3}(\.\d{1,3}){3})(:|[/?#]|$)/i.test(t);
    return (local ? 'http://' : 'https://') + t;
  }
  const base = BUSCADORES[buscador] || BUSCADOR;
  return base + encodeURIComponent(t).replace(/%20/g, '+');
}
module.exports = { normalizar, esDireccion, BUSCADOR, BUSCADORES };
