// ===== Mi Diario — modo claro / oscuro / según el sistema =====
// Se carga en el <head> para pintar el modo correcto antes de mostrar la página.
(function () {
  var CLAVE = "miDiario.lector.ajustes";
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } }
  function aplicar() {
    var a = leer();
    var oscuro = a.modo === "oscuro" || (a.modo === "sistema" && !!(mq && mq.matches));
    var raiz = document.documentElement;
    if (oscuro) raiz.setAttribute("data-modo", "oscuro"); else raiz.removeAttribute("data-modo");
    if (a.tam) raiz.style.setProperty("--r-tam", a.tam + "px");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = oscuro ? "#34303d" : "#fff5f7";
    return oscuro;
  }
  window.MiTema = { aplicar: aplicar };
  aplicar();
  // si el sistema cambia de modo (por ejemplo, al anochecer), la página cambia sola
  if (mq) { if (mq.addEventListener) mq.addEventListener("change", aplicar); else if (mq.addListener) mq.addListener(aplicar); }
  window.addEventListener("storage", function (e) { if (e.key === CLAVE) aplicar(); });
})();
