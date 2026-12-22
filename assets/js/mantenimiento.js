/* Aviso de mantenimiento: redirige las páginas públicas a mantenimiento.html.
   Para quitar el mantenimiento, cambia ACTIVO a false y publica. */
(function () {
  var ACTIVO = false;
  if (!ACTIVO) return;
  var q = window.location.search;
  if (/(?:^|[?&])ver=1(?:&|$)/.test(q)) return;
  var s = document.currentScript;
  var src = s && s.src ? s.src : '';
  var base = src.replace(/assets\/js\/mantenimiento\.js(?:\?.*)?$/, '');
  window.location.replace(base + 'mantenimiento.html');
})();
