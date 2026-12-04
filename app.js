// ===== Mi Diario — lógica de la página principal =====

const CLAVE_SESION = "miDiario.sesion";

// ---------- Sesión (una vez por dispositivo) ----------
// Se guarda en el almacenamiento del navegador de este dispositivo.
// Mientras no se cierre sesión ni se borren los datos del navegador, no se vuelve a pedir.
function leerSesion() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_SESION));
  } catch (e) {
    return null;
  }
}

function guardarSesion(datos) {
  try {
    localStorage.setItem(CLAVE_SESION, JSON.stringify(datos));
  } catch (e) {
    /* si el navegador no permite guardar, la sesión dura solo mientras la página esté abierta */
  }
}

async function hashTexto(texto) {
  if (window.crypto && crypto.subtle) {
    const bytes = new TextEncoder().encode(texto);
    const buffer = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(buffer)).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  return null;
}

// ---------- Saludo según la hora ----------
function saludo(hora) {
  if (hora >= 5 && hora < 12) return "Buenos días";
  if (hora >= 12 && hora < 20) return "Buenas tardes";
  return "Buenas noches";
}

// ---------- Versículo del día ----------
// Cambia una vez al día: todos los dispositivos ven el mismo versículo ese día.
function versiculoDelDia(fecha) {
  const lista = window.VERSICULOS || [];
  if (!lista.length) return null;
  const diaLocal = Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()) / 86400000;
  // mezcla simple para que el orden no siga la lista
  const indice = (diaLocal * 7919) % lista.length;
  return lista[indice];
}

// ---------- Cumpleaños del día (desde Google Calendar) ----------
const CLAVE_CUMPLES = "miDiario.cumples";
function pintarCumples(nombres) {
  const el = document.getElementById("cumples");
  if (!nombres || !nombres.length) { el.hidden = true; return; }
  const lista = nombres.length === 1 ? nombres[0] : nombres.slice(0, -1).join(", ") + " y " + nombres[nombres.length - 1];
  el.textContent = "🎂 Hoy " + (nombres.length === 1 ? "cumple " : "cumplen ") + lista;
  el.title = el.textContent;
  el.hidden = false;
}
async function cargarCumples(ahora) {
  const hoy = new Date(ahora); hoy.setHours(0, 0, 0, 0);
  const clave = hoy.toDateString();
  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem(CLAVE_CUMPLES)); } catch (e) {}
  pintarCumples(guardado && guardado.dia === clave ? guardado.nombres : []);
  if (!Nube.activa() || !Nube.claveGuardada()) return;
  try {
    const manana = new Date(hoy); manana.setDate(manana.getDate() + 1);
    const r = await Nube.llamar("cumpleanos.hoy", { desde: hoy.getTime(), hasta: manana.getTime() });
    localStorage.setItem(CLAVE_CUMPLES, JSON.stringify({ dia: clave, nombres: r.nombres || [] }));
    if (ultimoDia === ahora.toDateString()) pintarCumples(r.nombres || []);
  } catch (e) {}   // sin conexión o script sin actualizar: queda lo guardado
}

// ---------- Pintar la página principal ----------
let ultimoDia = null;

function actualizarInicio() {
  const sesion = leerSesion();
  const ahora = new Date();
  const nombre = sesion && sesion.nombre ? sesion.nombre : "";

  document.getElementById("greeting-text").textContent =
    nombre ? `${saludo(ahora.getHours())}, ${nombre}` : saludo(ahora.getHours());

  const fechaTexto = ahora.toLocaleDateString("es-CL", {
    weekday: "long", day: "numeric", month: "long"
  });
  document.getElementById("today").textContent = fechaTexto.charAt(0).toUpperCase() + fechaTexto.slice(1);

  const dia = ahora.toDateString();
  if (dia !== ultimoDia) {
    ultimoDia = dia;
    cargarCumples(ahora);
    const v = versiculoDelDia(ahora);
    if (v) {
      document.getElementById("verse-text").textContent = `“${v.texto}”`;
      document.getElementById("verse-ref").textContent = `${v.cita} · RV 1909`;
    }
  }
}

// ---------- Barra lateral ----------
function abrirMenu(abrir) {
  if (abrir) pintarAccesosCarpetas();
  document.body.classList.toggle("menu-open", abrir);
  document.getElementById("sidebar").setAttribute("aria-hidden", String(!abrir));
  document.getElementById("menu-open").setAttribute("aria-expanded", String(abrir));
}

// ---------- Aviso "Próximamente" ----------
let temporizadorToast;
function mostrarAviso(texto) {
  const t = document.getElementById("toast");
  t.textContent = texto;
  t.classList.add("show");
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => t.classList.remove("show"), 1800);
}

const NOMBRES = {
  finanzas: "Finanzas", universidad: "Universidad", biblia: "Biblia", libros: "Libros"
};

// Accesos directos a carpetas de Apuntes marcadas con «Mostrar en el menú lateral»
const COLORES_CARPETA = ["#f3a0ad", "#bed1e3", "#92a1c3", "#cca1c9", "#ffd3dd"];
function pintarAccesosCarpetas() {
  document.querySelectorAll(".nav-item.acceso").forEach(e => e.closest("li").remove());
  let carpetas = {};
  try { carpetas = JSON.parse(localStorage.getItem("miDiario.apuntes.carpetas")) || {}; } catch (e) {}
  const normal = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const vivas = Object.entries(carpetas).filter(([, c]) => c && !c.borrado);
  let marcadas = vivas.filter(([, c]) => c.menu);
  // si todavía no se ha elegido ninguna, «Prédicas» aparece por defecto
  if (!marcadas.length && !localStorage.getItem("miDiario.apuntes.menuIniciado")) marcadas = vivas.filter(([, c]) => normal(c.n) === "predicas");
  const ref = document.getElementById("li-apuntes");
  if (!ref) return;
  marcadas.sort(([, a], [, b]) => a.n.localeCompare(b.n)).reverse().forEach(([id, c]) => {
    const li = document.createElement("li");
    li.innerHTML = '<a href="#" class="nav-item sub acceso"><span class="dot"></span><span></span></a>';
    li.querySelector(".dot").style.background = COLORES_CARPETA[c.c] || COLORES_CARPETA[0];
    li.querySelector("span:last-child").textContent = c.n;
    li.querySelector("a").addEventListener("click", (e) => { e.preventDefault(); location.href = "apuntes.html#c=" + encodeURIComponent(id); });
    ref.after(li);
  });
}

function irArea(area) {
  if (area === "inicio") { abrirMenu(false); return; }
  if (area === "biblia") { location.href = "biblia.html"; return; }
  if (area === "planes") { location.href = "planes.html"; return; }
  if (area === "apuntes") { location.href = "apuntes.html"; return; }
  if (area === "calendario") { location.href = "calendario.html"; return; }
  if (area === "libros") { location.href = "libros.html"; return; }
  if (area === "universidad") { location.href = "universidad.html"; return; }
  if (area === "finanzas") { location.href = "finanzas.html"; return; }
  abrirMenu(false);
  mostrarAviso(`${NOMBRES[area] || "Esta sección"}: próximamente`);
}

// ---------- Mostrar la pantalla correcta ----------
function mostrarApp() {
  document.getElementById("login").hidden = true;
  document.getElementById("app").hidden = false;
  actualizarInicio();
}

function mostrarLogin() {
  document.getElementById("app").hidden = true;
  document.getElementById("login").hidden = false;
  const conClave = Nube.activa();
  document.getElementById("campo-pin").hidden = conClave;
  document.getElementById("campo-clave").hidden = !conClave;
  const previa = leerSesion();
  if (previa && previa.nombre) document.getElementById("login-name").value = previa.nombre;
  document.getElementById(previa && previa.nombre && conClave ? "login-clave" : "login-name").focus();
}

// Hay sesión válida si existe y, cuando el script de Google está configurado, trae la clave
function sesionValida() {
  const s = leerSesion();
  return !!(s && (!Nube.activa() || s.clave));
}

// ---------- Eventos ----------
document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = document.getElementById("login-name").value.trim();
  const error = document.getElementById("login-error");
  const boton = e.target.querySelector("button[type=submit]");
  const fallar = (msg) => { error.textContent = msg; error.hidden = false; };
  error.hidden = true;
  if (!nombre) return fallar("Escribe tu nombre.");

  if (Nube.activa()) {
    // Con el script de Google: la clave se comprueba una vez y queda guardada en este dispositivo
    const clave = document.getElementById("login-clave").value.trim();
    if (!clave) return fallar("Escribe la clave que te dio el script.");
    boton.disabled = true; boton.textContent = "Comprobando…";
    try {
      await Nube.llamar("ping", {}, clave);
    } catch (err) {
      return fallar(err.message);
    } finally {
      boton.disabled = false; boton.textContent = "Entrar";
    }
    guardarSesion({ nombre, clave, desde: new Date().toISOString() });
  } else {
    const pin = document.getElementById("login-pin").value.trim();
    if (!/^\d{4}$/.test(pin)) return fallar("El PIN debe tener 4 números.");
    guardarSesion({ nombre, pinHash: await hashTexto(pin), desde: new Date().toISOString() });
  }
  mostrarApp();
});

document.getElementById("menu-open").addEventListener("click", () => abrirMenu(true));
document.getElementById("menu-close").addEventListener("click", () => abrirMenu(false));
document.getElementById("scrim").addEventListener("click", () => abrirMenu(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") abrirMenu(false); });

document.querySelectorAll("[data-area]").forEach(el => {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    irArea(el.dataset.area);
  });
});

document.getElementById("logout").addEventListener("click", () => {
  if (confirm("¿Cerrar sesión en este dispositivo?")) {
    try { localStorage.removeItem(CLAVE_SESION); } catch (e) {}
    abrirMenu(false);
    document.getElementById("login-form").reset();
    mostrarLogin();
  }
});

// Actualiza el saludo (y el versículo si cambió el día) cada minuto y al volver a la app
setInterval(actualizarInicio, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && sesionValida()) actualizarInicio();
});

// ---------- Arranque ----------
if (sesionValida()) {
  mostrarApp();
} else {
  mostrarLogin();
}
