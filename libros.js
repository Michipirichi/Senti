// ===== Mi Diario — Libros: biblioteca =====
const $ = (id) => document.getElementById(id);

try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

const ICONO_NUBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z"/></svg>';
const ICONO_LISTO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 10"/></svg>';

let tAviso;
function aviso(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("show"), 2400); }
const leerLS = (k, def) => { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };
const guardarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

let estanteSel = leerLS("miDiario.libros.estante", "");
let leidosAbiertos = leerLS("miDiario.libros.leidosAbiertos", true);
let enLista = leerLS("miDiario.libros.enLista", false);
const ICONO_GRILLA = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>';
const ICONO_LISTA = '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h1M4 12h1M4 18h1"/></svg>';
function pintarBotonVista() {
  // el botón muestra la vista a la que se cambia
  $("btn-vista").innerHTML = enLista ? ICONO_GRILLA : ICONO_LISTA;
  $("btn-vista").setAttribute("aria-label", enLista ? "Ver como portadas" : "Ver en lista");
}
$("btn-vista").addEventListener("click", () => { enLista = !enLista; guardarLS("miDiario.libros.enLista", enLista); pintarBotonVista(); pintar(); });
pintarBotonVista();
let busqueda = "";
const bajando = {};   // id → avance 0..1 mientras se descarga

// ---------- Pintar ----------
function textoAvance(l, e) {
  let p = {};
  try { p = JSON.parse(e.pos || "{}"); } catch (x) {}
  if (p.txt) return p.txt;
  return Math.round((e.av || 0) * 100) + "% · " + l.tipo.toUpperCase();
}
function nodoPortada(l) {
  const e = Libros.estado(l.id);
  const p = Libros.portadaGenerada(l.n, l.id);
  if (e.portada) {
    Libros.portada(l.id).then(url => {
      if (!url) return;
      p.classList.remove("generada");
      p.style.background = "";
      const s = p.querySelector(":scope > span:not(.marca-nube)");
      if (s) s.remove();
      const img = new Image(); img.src = url; img.alt = "";
      p.prepend(img);
      if (bajando[l.id] != null) ponerBarra(p, bajando[l.id]);
    });
  }
  if (bajando[l.id] != null) ponerBarra(p, bajando[l.id]);
  return p;
}
function ponerBarra(p, av) {
  let b = p.querySelector(".bajando");
  if (!b) { p.insertAdjacentHTML("beforeend", '<div class="velo-bajando"></div><div class="bajando"><i></i></div>'); b = p.querySelector(".bajando"); }
  b.firstChild.style.width = Math.round(av * 100) + "%";
}

function pintar() {
  const d = Libros.datos;
  // estantes
  const est = $("estantes");
  est.innerHTML = "";
  if (d.estantes.length) {
    if (estanteSel && !d.estantes.includes(estanteSel)) estanteSel = "";
    [["", "Todos"]].concat(d.estantes.map(x => [x, x])).forEach(([v, t]) => {
      const b = document.createElement("button");
      b.textContent = t;
      b.className = v === estanteSel ? "activo" : "";
      b.addEventListener("click", () => { estanteSel = v; guardarLS("miDiario.libros.estante", v); pintar(); });
      est.appendChild(b);
    });
  }
  const q = busqueda.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const libros = d.libros.filter(l => (!estanteSel || l.estante === estanteSel) &&
    (!q || l.n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q)));
  const grupo = (s) => libros.filter(l => Libros.estado(l.id).estado === s);
  const leyendo = grupo("leyendo").sort((a, b) => (Libros.estado(b.id).t || 0) - (Libros.estado(a.id).t || 0));
  const porLeer = grupo("porleer").sort((a, b) => a.n.localeCompare(b.n, "es"));
  const leidos = grupo("leido").sort((a, b) => (Libros.estado(b.id).t || 0) - (Libros.estado(a.id).t || 0));

  $("sec-leyendo").hidden = !leyendo.length;
  const ll = $("lista-leyendo");
  ll.innerHTML = "";
  leyendo.forEach(l => ll.appendChild(fila(l, true)));

  const grilla = (cont, lista) => {
    cont.innerHTML = "";
    cont.classList.toggle("en-lista", enLista);
    lista.forEach(l => {
      if (enLista) { cont.appendChild(fila(l, false)); return; }
      const b = document.createElement("button");
      b.className = "libro";
      const p = nodoPortada(l);
      if (!Libros.estaDescargado(l.id)) p.insertAdjacentHTML("beforeend", `<span class="marca-nube" aria-label="Solo en la nube">${ICONO_NUBE}</span>`);
      b.appendChild(p);
      const n = document.createElement("span");
      n.className = "nombre";
      n.textContent = l.n;
      b.appendChild(n);
      conToques(b, l);
      cont.appendChild(b);
    });
  };
  $("sec-porleer").hidden = !porLeer.length;
  grilla($("grilla-porleer"), porLeer);
  $("sec-leidos").hidden = !leidos.length;
  $("tit-leidos").textContent = "Leídos · " + leidos.length;
  $("tit-leidos").setAttribute("aria-expanded", String(leidosAbiertos));
  $("grilla-leidos").hidden = !leidosAbiertos;
  grilla($("grilla-leidos"), leidos);
  pintarResto(d, libros, q);
}

// Fila de lista: portada chica, título y avance (o estante y formato)
function fila(l, conAvance) {
    const e = Libros.estado(l.id);
    const b = document.createElement("button");
    b.className = "leyendo";
    b.appendChild(nodoPortada(l));
    const t = document.createElement("div");
    t.className = "txt";
    t.innerHTML = conAvance ? '<b></b><small></small><div class="avance"><i></i></div>' : '<b></b><span class="info-lista"></span>';
    t.querySelector("b").textContent = l.n;
    if (conAvance) {
      t.querySelector("small").textContent = textoAvance(l, e);
      t.querySelector(".avance i").style.width = Math.round((e.av || 0) * 100) + "%";
    } else {
      t.querySelector(".info-lista").textContent = [l.estante, l.tipo.toUpperCase(), Libros.formatoMB(l.tam)].filter(Boolean).join(" · ");
    }
    b.appendChild(t);
    b.insertAdjacentHTML("beforeend", Libros.estaDescargado(l.id)
      ? `<span class="icono-desc si" aria-label="En el celular">${ICONO_LISTO}</span>`
      : `<span class="icono-desc no" aria-label="Solo en la nube">${ICONO_NUBE}</span>`);
    conToques(b, l);
    return b;
}

function pintarResto(d, libros, q) {
  const nada = !d.libros.length;
  $("vacio").hidden = !nada;
  $("abrir-carpeta").hidden = !d.carpeta;
  if (d.carpeta) $("abrir-carpeta").href = d.carpeta;
  $("aviso").hidden = nada || libros.length > 0;
  $("aviso").textContent = q ? "Ningún libro con ese título." : "No hay libros en este estante.";
  const bytes = Libros.bytesEnCelular();
  $("espacio").textContent = bytes ? "Libros en este celular: " + Libros.formatoMB(bytes) : "";
}

$("tit-leidos").addEventListener("click", () => { leidosAbiertos = !leidosAbiertos; guardarLS("miDiario.libros.leidosAbiertos", leidosAbiertos); pintar(); });
$("btn-buscar").addEventListener("click", () => {
  const b = $("buscar");
  b.hidden = !b.hidden;
  if (!b.hidden) b.focus(); else { b.value = ""; busqueda = ""; pintar(); }
});
$("buscar").addEventListener("input", (e) => { busqueda = e.target.value.trim(); pintar(); });

// ---------- Tocar y mantener presionado ----------
function conToques(el, l) {
  let t = null, largo = false, x0 = 0, y0 = 0;
  const cancelar = () => { clearTimeout(t); t = null; el.classList.remove("presionado"); };
  el.addEventListener("pointerdown", (e) => {
    largo = false; x0 = e.clientX; y0 = e.clientY;
    el.classList.add("presionado");
    t = setTimeout(() => { largo = true; el.classList.remove("presionado"); if (navigator.vibrate) navigator.vibrate(15); abrirOpciones(l.id); }, 480);
  });
  el.addEventListener("pointermove", (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) cancelar(); });
  ["pointerup", "pointerleave", "pointercancel"].forEach(ev => el.addEventListener(ev, cancelar));
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!largo) { largo = true; abrirOpciones(l.id); } });
  el.addEventListener("click", (e) => { if (largo) { e.preventDefault(); largo = false; return; } abrirLibro(l.id); });
}

// ---------- Abrir (descargando si hace falta) ----------
async function asegurarDescargado(id) {
  if (Libros.estaDescargado(id) && await Libros.archivo(id)) return true;
  if (!Nube.activa() || !navigator.onLine) { aviso("Para descargar este libro necesitas internet."); return false; }
  if (bajando[id] != null) return false;
  bajando[id] = 0;
  pintar();
  try {
    const buf = await Libros.descargar(id, (av) => {
      bajando[id] = av;
      pintarBarras(id);
    });
    delete bajando[id];
    const l = Libros.datos.libros.find(x => x.id === id);
    // EPUB sin portada: se usa la que trae adentro (y se guarda en Drive para los demás aparatos)
    if (l && l.tipo === "epub" && !Libros.estado(id).portada) {
      const img = await Libros.portadaEPUB(buf);
      if (img) await Libros.subirPortada(id, img).catch(() => {});
    }
    pintar();
    return true;
  } catch (e) {
    delete bajando[id];
    pintar();
    aviso(e.sinConexion ? "Se cortó internet. Inténtalo de nuevo." : e.message);
    return false;
  }
}
function pintarBarras(id) {
  // vuelve a pintar solo las barras de avance (sin rehacer la grilla)
  const l = Libros.datos.libros.find(x => x.id === id);
  if (!l) return;
  document.querySelectorAll(".libro, .leyendo").forEach(el => {
    const nombre = el.querySelector(".nombre, b");
    if (nombre && nombre.textContent === l.n) ponerBarra(el.querySelector(".portada"), bajando[id] || 0);
  });
}
async function abrirLibro(id) {
  if (!(await asegurarDescargado(id))) return;
  location.href = "lector.html?id=" + encodeURIComponent(id);
}

// ---------- Hoja de opciones ----------
let libroSel = null;
function abrirOpciones(id) {
  const l = Libros.datos.libros.find(x => x.id === id);
  if (!l) return;
  libroSel = id;
  $("hl-titulo").textContent = l.n;
  $("hl-info").textContent = l.tipo.toUpperCase() + " · " + Libros.formatoMB(l.tam) + (l.estante ? " · " + l.estante : "");
  const p = $("hl-portada");
  p.innerHTML = "";
  p.appendChild(nodoPortada(l));
  pintarOpciones();
  $("velo").hidden = false;
  $("hoja-libro").hidden = false;
}
function pintarOpciones() {
  const id = libroSel, l = Libros.datos.libros.find(x => x.id === id);
  if (!l) return;
  const e = Libros.estado(id);
  document.querySelectorAll("#hl-estado button").forEach(b => b.classList.toggle("activo", b.dataset.e === e.estado));
  const sel = $("hl-estante");
  sel.innerHTML = "";
  const opt = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };
  opt("", "Sin estante");
  Libros.datos.estantes.forEach(x => opt(x, x));
  opt("+", "＋ Nuevo estante…");
  sel.value = l.estante || "";
  const desc = Libros.estaDescargado(id);
  $("hl-primera").hidden = l.tipo !== "pdf";
  $("hl-quitar-portada").hidden = !e.portada;
  $("hl-descarga").textContent = desc ? "Quitar del celular (queda en la nube) · " + Libros.formatoMB(l.tam) : "Descargar al celular · " + Libros.formatoMB(l.tam);
}
function cerrarOpciones() { $("velo").hidden = true; $("hoja-libro").hidden = true; libroSel = null; pintar(); }
$("velo").addEventListener("click", cerrarOpciones);
$("hl-listo").addEventListener("click", cerrarOpciones);

document.querySelectorAll("#hl-estado button").forEach(b => b.addEventListener("click", () => {
  if (!libroSel) return;
  Libros.cambiar(libroSel, { estado: b.dataset.e });
  pintarOpciones();
  marcarPendiente();
}));

$("hl-estante").addEventListener("change", async (ev) => {
  const id = libroSel, l = Libros.datos.libros.find(x => x.id === id);
  let v = ev.target.value;
  if (v === "+") {
    v = (prompt("Nombre del estante nuevo:") || "").trim().slice(0, 60);
    if (!v) { ev.target.value = l.estante || ""; return; }
  }
  if (!Nube.activa()) { aviso("Para cambiar de estante necesitas estar conectada."); ev.target.value = l.estante || ""; return; }
  try {
    await Nube.llamar("libros.mover", { id, estante: v });
    l.estante = v;
    if (v && !Libros.datos.estantes.includes(v)) { Libros.datos.estantes.push(v); Libros.datos.estantes.sort((a, b) => a.localeCompare(b, "es")); }
    aviso(v ? "Movido a «" + v + "»" : "Quedó sin estante");
    pintarOpciones();
    $("hl-info").textContent = l.tipo.toUpperCase() + " · " + Libros.formatoMB(l.tam) + (l.estante ? " · " + l.estante : "");
    Libros.sincronizar().then(pintar).catch(() => {});
  } catch (e) { aviso(e.message); ev.target.value = l.estante || ""; }
});

$("hl-subir").addEventListener("click", () => $("hl-archivo").click());
$("hl-archivo").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  ev.target.value = "";
  if (!f || !libroSel) return;
  await cambiarPortada(() => Libros.subirPortada(libroSel, f));
});
$("hl-primera").addEventListener("click", async () => {
  const id = libroSel;
  if (!(await asegurarDescargado(id))) return;
  await cambiarPortada(async () => Libros.subirPortada(id, await Libros.primeraPaginaPDF(await Libros.archivo(id))));
});
$("hl-quitar-portada").addEventListener("click", () => cambiarPortada(() => Libros.quitarPortada(libroSel)));
async function cambiarPortada(hacer) {
  if (!Nube.activa()) { aviso("Para cambiar la portada necesitas estar conectada."); return; }
  const id = libroSel;
  aviso("Guardando portada…");
  try {
    await hacer();
    aviso("Portada guardada");
    if (libroSel === id) { const l = Libros.datos.libros.find(x => x.id === id); $("hl-portada").innerHTML = ""; $("hl-portada").appendChild(nodoPortada(l)); pintarOpciones(); }
  } catch (e) { aviso(e.message || "No pude guardar la portada"); }
}

$("hl-descarga").addEventListener("click", async () => {
  const id = libroSel;
  if (Libros.estaDescargado(id)) {
    await Libros.quitar(id);
    aviso("Quitado del celular · sigue en tu Drive");
  } else {
    aviso("Descargando…");
    if (await asegurarDescargado(id)) aviso("Listo, ya está en el celular");
  }
  if (libroSel === id) pintarOpciones();
});

// ---------- Sincronizar ----------
function marcarPendiente() { $("estado-sync").className = "estado-sync pendiente"; }
async function actualizar() {
  if (!Nube.activa()) return;
  try {
    await Libros.sincronizar();
    $("estado-sync").className = "estado-sync";
    pintar();
  } catch (e) {
    if (!e.sinConexion && !Libros.datos.libros.length) { $("aviso").hidden = false; $("aviso").textContent = e.message; }
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) Libros.sincronizar().catch(() => {}); else actualizar(); });

pintar();
actualizar();
