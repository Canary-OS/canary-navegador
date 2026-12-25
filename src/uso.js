// Contador de tiempo de uso (Windows 1.4.9, pedido por Sergio):
// horas acumuladas usando el navegador, visibles en Configuración.
// El total vive en userData (uso.json), así que sobrevive a las
// actualizaciones y a cerrar/abrir; main.js lo guarda cada 10 s y
// al salir, para perder como mucho 10 s si algo se cierra mal.
function segundosGuardados(datos) {
  const n = datos && Number(datos.segundosTotales);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
// 1.5.1 (Sergio): solo cuenta cuando se usa de verdad.
// 1.0.8/1.5.5 revision: visible y sin minimizar cuenta aunque
// el foco este en otro programa; exigir foco pausaba de mas y
// el contador pasaba lento. Minimizado/oculto/bloqueado no suma.
function crearContadorActivo(baseSegundos, ahoraMs) {
  let acumuladoMs = segundosGuardados({ segundosTotales: baseSegundos }) * 1000;
  let ultimoMs = ahoraMs == null ? Date.now() : ahoraMs;
  let activo = false;
  return {
    // Llamar cada segundo (o al cambiar el foco) con si se usa.
    marcar(esActivo, ahora) {
      const t = ahora == null ? Date.now() : ahora;
      if (activo && t > ultimoMs) acumuladoMs += t - ultimoMs;
      ultimoMs = t;
      activo = !!esActivo;
    },
    segundos(ahora) {
      const t = ahora == null ? Date.now() : ahora;
      const extra = activo && t > ultimoMs ? t - ultimoMs : 0;
      return Math.floor((acumuladoMs + extra) / 1000);
    },
    get activo() { return activo; },
  };
}
function segundosActuales(baseSegundos, inicioMs, ahoraMs) {
  const base = segundosGuardados({ segundosTotales: baseSegundos });
  const transcurridos = Math.max(0, Math.floor(((ahoraMs || Date.now()) - (inicioMs || Date.now())) / 1000));
  return base + transcurridos;
}
function formatearUso(segundos) {
  const total = Math.max(0, Math.floor(Number(segundos) || 0));
  const dias = Math.floor(total / 86400);
  const horas = Math.floor((total % 86400) / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  if (dias > 0) return dias + (dias === 1 ? ' día ' : ' días ') + horas + ' h ' + minutos + ' min';
  if (horas > 0) return horas + ' h ' + minutos + ' min';
  if (minutos > 0) return minutos + ' min';
  return 'menos de 1 min';
}
module.exports = { segundosGuardados, segundosActuales, formatearUso, crearContadorActivo };
