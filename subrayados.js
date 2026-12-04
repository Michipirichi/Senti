// ===== Mi Diario — Subrayados de todos los libros =====
const $ = (id) => document.getElementById(id);
try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

let tAviso;
function aviso(t, ms) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("show"), ms || 2400); }

const prm = new URLSearchParams(location.search);
let fLibro = prm.get("libro") || "", fColor = null, fCom = false, fTexto = "";
const sinTildes = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const posDe = (s) => { try { return JSON.parse(s.pos || "{}"); } catch (e) { return {}; } };

$("btn-volver").addEventListener("click", () => {
  if (prm.get("libro") && document.referrer.includes("lector.html")) history.back();
  else location.href = "libros.html";
});

function pintarFiltros() {
  const todos = Libros.subrayadosVivos();
  // libros que tienen subrayados
  const libros = {};
  todos.forEach(([, s]) => { libros[s.libro] = s.ti || (Libros.datos.libros.find(l => l.id === s.libro) || {}).n || "Libro"; });
  const sel = $("f-libro");
  sel.innerHTML = "";
  const opt = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };
  opt("", "Todos los libros");
  Object.entries(libros).sort((a, b) => a[1].localeCompare(b[1], "es")).forEach(([id, n]) => opt(id, n));
  if (fLibro && !libros[fLibro]) opt(fLibro, (Libros.datos.libros.find(l => l.id === fLibro) || {}).n || "Este libro");
  sel.value = fLibro;
  $("f-com").classList.toggle("activo", fCom);
  const cont = $("f-colores");
  cont.querySelectorAll("button").forEach(b => b.remove());
  const nombres = Libros.nombresColores();
  Libros.COLORES_SB.forEach((c, i) => {
    const b = document.createElement("button");
    b.style.background = c;
    b.className = fColor === i ? "activo" : "";
    b.setAttribute("aria-label", nombres[i]);
    b.addEventListener("click", () => { fColor = fColor === i ? null : i; pintar(); });
    cont.insertBefore(b, $("f-nombre"));
  });
  $("f-nombre").textContent = fColor == null ? "" : nombres[fColor];
}

function pintar() {
  pintarFiltros();
  const q = sinTildes(fTexto);
  let lista = Libros.subrayadosVivos().filter(([, s]) =>
    (!fLibro || s.libro === fLibro) && (fColor == null || s.c === fColor) && (!fCom || (s.com || "").trim()) &&
    (!q || sinTildes(s.x).includes(q) || sinTildes(s.com).includes(q)));
  // con un libro elegido, en el orden del libro; si no, los más recientes primero
  if (fLibro) lista.sort((x, y) => { const a = posDe(x[1]), b = posDe(y[1]); return ((a.p || 0) - (b.p || 0)) || ((a.c || 0) - (b.c || 0)) || ((a.a || 0) - (b.a || 0)); });
  else lista.sort((x, y) => (y[1].t || 0) - (x[1].t || 0));
  const cont = $("lista");
  cont.innerHTML = "";
  lista.forEach(([id, s]) => {
    const b = document.createElement("button");
    b.className = "item-sb";
    b.style.setProperty("--sb", Libros.COLORES_SB[s.c] || Libros.COLORES_SB[0]);
    b.innerHTML = '<div class="x"></div>' + (s.com ? '<div class="com"></div>' : "") + '<div class="de"></div>';
    b.querySelector(".x").textContent = "“" + s.x + "”";
    if (s.com) b.querySelector(".com").textContent = "✎ " + s.com;
    b.querySelector(".de").textContent = (fLibro ? "" : (s.ti || "Libro") + " · ") + (s.lu || "");
    b.addEventListener("click", () => abrir(id, s));
    cont.appendChild(b);
  });
  const total = Libros.subrayadosVivos().length;
  $("vacio").hidden = total > 0;
  $("contador").textContent = total ? (lista.length === 1 ? "1 subrayado" : lista.length + " subrayados") : "";
}

async function abrir(id, s) {
  if (!Libros.estaDescargado(s.libro)) {
    if (!Libros.datos.libros.find(l => l.id === s.libro)) { aviso("Ese libro ya no está en tu carpeta de Libros."); return; }
    if (!Nube.activa() || !navigator.onLine) { aviso("Para abrir este libro necesitas internet (no está descargado)."); return; }
    aviso("Descargando el libro…", 60000);
    try { await Libros.descargar(s.libro, (av) => aviso("Descargando el libro… " + Math.round(av * 100) + "%", 60000)); }
    catch (e) { aviso(e.message); return; }
  }
  location.href = "lector.html?id=" + encodeURIComponent(s.libro) + "&sb=" + encodeURIComponent(id);
}

$("f-libro").addEventListener("change", (e) => { fLibro = e.target.value; pintar(); });
$("f-com").addEventListener("click", () => { fCom = !fCom; pintar(); });
$("buscar").addEventListener("input", (e) => { fTexto = e.target.value.trim(); pintar(); });

pintar();
Promise.all([Libros.sincronizarSubrayados(), Libros.datos.libros.length ? null : Libros.sincronizar()]).then(pintar).catch(() => {});
