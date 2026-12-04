// ===== Mi Diario — Lector de libros (PDF y EPUB) =====
const $ = (id) => document.getElementById(id);
const idLibro = new URLSearchParams(location.search).get("id") || "";
// dentro de un apunte (pantalla dividida) el lector va sin botón de volver
const embebido = new URLSearchParams(location.search).has("embebido");
if (embebido) document.documentElement.classList.add("embebido");
let libro = null, tipo = "", total = 0;   // total = páginas (PDF) o capítulos (EPUB)

let tAviso;
function aviso(t, ms) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("show"), ms || 2400); }
const leerLS = (k, def) => { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };
const guardarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const posGuardada = () => { try { return JSON.parse(Libros.estado(idLibro).pos || "{}"); } catch (e) { return {}; } };

// ---------- Avance: se guarda al detenerse y marca el estado solo ----------
let tPos = null, ultimoAv = 0;
function registrar(pos, av, txt) {
  ultimoAv = av;
  $("pie-txt").textContent = txt;
  $("pie-barra").style.width = Math.round(av * 100) + "%";
  clearTimeout(tPos);
  tPos = setTimeout(() => {
    const e = Libros.estado(idLibro);
    const cambios = { pos: JSON.stringify(Object.assign({}, pos, { txt })), av: Math.round(av * 1000) / 1000 };
    if (av >= 0.995 && e.estado !== "leido") { cambios.estado = "leido"; aviso("¡Terminaste! Lo marqué como leído 🎉", 3500); }
    Libros.cambiar(idLibro, cambios);
  }, 800);
}
function guardarYa() {
  if (tPos) { clearTimeout(tPos); tPos = null; }
  return Libros.sincronizar().catch(() => {});
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { forzarRegistro(); guardarYa(); } });
window.addEventListener("pagehide", () => { forzarRegistro(); });
let forzarRegistro = () => {};

// ---------- Barra y pie: se esconden al tocar el texto ----------
function alternarInmersivo(e) {
  const m = e.target.closest("mark.sb");
  if (m && window.SB) { window.SB.abrir(m.dataset.id); return; }
  if (e.target.closest("a, button, input, .nav-cap")) return;
  if (getSelection && String(getSelection()).length) return;
  document.body.classList.toggle("inmersivo");
}

// ---------- Hojas ----------
function abrirHoja(id) { $("velo").hidden = false; $(id).hidden = false; }
function cerrarHojas() { $("velo").hidden = true; ["hoja-indice", "hoja-ajustes", "hoja-sb", "hoja-apunte", "hoja-apuntes-libro"].forEach(h => { if ($(h)) $(h).hidden = true; }); }
$("velo").addEventListener("click", cerrarHojas);
$("aj-listo").addEventListener("click", cerrarHojas);
$("btn-ajustes").addEventListener("click", () => {
  if (tipo === "pdf") { $("ir-pag").max = total; $("ir-pag").value = pdfActual; }
  abrirHoja("hoja-ajustes");
});

// ==========================================================
//  PDF
// ==========================================================
let pdfLib = null, pdf = null, pdfActual = 1, zoom = leerLS("miDiario.lector.zoom", 1), proporcion = 1.414;
const renderizadas = new Map();   // número de página → canvas
let obs = null;

function anchoBase() { return Math.min(document.documentElement.clientWidth - 12, 900); }
function anchoPagina() { return Math.round(anchoBase() * zoom); }

async function abrirPDF(buffer) {
  const lib = await Libros.pdfjs();
  pdfLib = lib;
  pdf = await lib.getDocument({ data: new Uint8Array(buffer) }).promise;
  total = pdf.numPages;
  const p1 = await pdf.getPage(1);
  const v = p1.getViewport({ scale: 1 });
  proporcion = v.height / v.width;
  $("aj-pdf").hidden = false;
  armarPaginas();
  // índice (marcadores del PDF)
  try {
    const outline = await pdf.getOutline();
    if (outline && outline.length) {
      const items = [];
      const recorrer = async (lista, nivel) => {
        for (const o of lista) {
          let pag = null;
          try {
            const dest = typeof o.dest === "string" ? await pdf.getDestination(o.dest) : o.dest;
            if (dest && dest[0]) pag = (await pdf.getPageIndex(dest[0])) + 1;
          } catch (e) {}
          if (pag) items.push({ t: o.title, pag, nivel });
          if (o.items && o.items.length && nivel < 1) await recorrer(o.items, nivel + 1);
        }
      };
      await recorrer(outline, 0);
      if (items.length) prepararIndice(items.map(x => ({ t: x.t, nivel: x.nivel, ir: () => irAPagina(x.pag), clave: x.pag })));
    }
  } catch (e) {}
  const pos = posGuardada();
  irAPagina(pos.p || 1, pos.f || 0, true);
}

function armarPaginas() {
  const cont = $("pdf");
  cont.innerHTML = "";
  renderizadas.clear();
  if (obs) obs.disconnect();
  const w = anchoPagina();
  for (let i = 1; i <= total; i++) {
    const d = document.createElement("div");
    d.className = "pag";
    d.dataset.n = i;
    d.style.width = w + "px";
    d.style.height = Math.round(w * proporcion) + "px";
    d.innerHTML = `<span class="num">${i}</span>`;
    cont.appendChild(d);
  }
  obs = new IntersectionObserver((entradas) => {
    entradas.forEach(en => { if (en.isIntersecting) dibujar(Number(en.target.dataset.n)); });
  }, { rootMargin: "150% 0px" });
  cont.querySelectorAll(".pag").forEach(d => obs.observe(d));
  $("zoom-txt").textContent = Math.round(zoom * 100) + "%";
}

const dibujando = new Set();
async function dibujar(n) {
  if (renderizadas.has(n) || dibujando.has(n)) return;
  dibujando.add(n);
  try {
    const pag = await pdf.getPage(n);
    const d = $("pdf").querySelector(`.pag[data-n="${n}"]`);
    if (!d) return;
    const w = anchoPagina();
    const v1 = pag.getViewport({ scale: 1 });
    const escala = (w / v1.width) * Math.min(window.devicePixelRatio || 1, 2);
    const vp = pag.getViewport({ scale: escala });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    d.style.height = Math.round(w * v1.height / v1.width) + "px";
    await pag.render({ canvasContext: c.getContext("2d"), viewport: vp, canvas: c }).promise;
    d.innerHTML = "";
    d.appendChild(c);
    renderizadas.set(n, c);
    // capa de texto invisible encima (para seleccionar y subrayar)
    try {
      const vpCss = pag.getViewport({ scale: w / v1.width });
      d.style.setProperty("--total-scale-factor", String(w / v1.width));
      d.style.setProperty("--scale-round-x", "1px");
      d.style.setProperty("--scale-round-y", "1px");
      const capa = document.createElement("div");
      capa.className = "textLayer";
      d.appendChild(capa);
      await new pdfLib.TextLayer({ textContentSource: pag.streamTextContent(), container: capa, viewport: vpCss }).render();
      if (window.alPintarPagina) window.alPintarPagina(n, capa);
    } catch (e) {}
    liberarLejanas();
  } catch (e) {
  } finally { dibujando.delete(n); }
}
// para no llenar la memoria, se borran las páginas lejanas a la actual
function liberarLejanas() {
  if (renderizadas.size <= 10) return;
  [...renderizadas.keys()].sort((a, b) => Math.abs(b - pdfActual) - Math.abs(a - pdfActual)).slice(0, renderizadas.size - 10).forEach(n => {
    const d = $("pdf").querySelector(`.pag[data-n="${n}"]`);
    if (d) d.innerHTML = `<span class="num">${n}</span>`;
    renderizadas.delete(n);
  });
}

function irAPagina(n, f, sinAnimar) {
  n = Math.max(1, Math.min(total, Number(n) || 1));
  const d = $("pdf").querySelector(`.pag[data-n="${n}"]`);
  if (!d) return;
  const y = d.getBoundingClientRect().top + window.scrollY - 64 + (f || 0) * d.offsetHeight;
  window.scrollTo({ top: Math.max(0, y), behavior: sinAnimar ? "auto" : "smooth" });
  setTimeout(seguirPDF, sinAnimar ? 50 : 400);
}

function seguirPDF() {
  if (!pdf) return;
  // la página actual es la que más se ve en la pantalla
  const alto = window.innerHeight;
  let actual = 1, f = 0, mejor = -1;
  for (const d of $("pdf").children) {
    const r = d.getBoundingClientRect();
    if (r.top > alto) break;
    if (r.bottom < 0) continue;
    const visible = Math.min(r.bottom, alto) - Math.max(r.top, 0);
    if (visible > mejor + 1) { mejor = visible; actual = Number(d.dataset.n); f = Math.min(1, Math.max(0, -r.top / r.height)); }
  }
  // al llegar al fondo de la última página, cuenta como terminado
  const alFinal = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 30;
  if (alFinal) actual = total;
  pdfActual = actual;
  const av = alFinal ? 1 : (actual - 1 + f) / total;
  registrar({ p: actual, f: Math.round(f * 1000) / 1000 }, av, `Pág. ${actual} de ${total}`);
  marcarIndice(actual);
}

function cambiarZoom(z) {
  const pos = { p: pdfActual };
  const d = $("pdf").querySelector(`.pag[data-n="${pdfActual}"]`);
  if (d) pos.f = Math.max(0, (window.innerHeight * 0.35 - d.getBoundingClientRect().top) / d.offsetHeight);
  zoom = Math.max(0.6, Math.min(3, Math.round(z * 100) / 100));
  guardarLS("miDiario.lector.zoom", zoom);
  armarPaginas();
  irAPagina(pos.p, pos.f, true);
}
$("zoom-menos").addEventListener("click", () => cambiarZoom(zoom - 0.2));
$("zoom-mas").addEventListener("click", () => cambiarZoom(zoom + 0.2));
$("zoom-ajustar").addEventListener("click", () => cambiarZoom(1));
$("ir-btn").addEventListener("click", () => { cerrarHojas(); irAPagina($("ir-pag").value); });
$("ir-pag").addEventListener("keydown", (e) => { if (e.key === "Enter") { cerrarHojas(); irAPagina($("ir-pag").value); } });

// ==========================================================
//  EPUB
// ==========================================================
let ep = null, cap = 0, largos = [], urlsImg = [];
let letra = leerLS("miDiario.lector.letra", 1.1);

function aplicarLetra() {
  $("epub").style.setProperty("--letra", letra + "rem");
  $("letra-txt").textContent = Math.round(letra / 1.1 * 100) + "%";
}
function cambiarLetra(d) {
  const f = fraccionCap();
  letra = Math.max(0.8, Math.min(1.8, Math.round((letra + d) * 100) / 100));
  guardarLS("miDiario.lector.letra", letra);
  aplicarLetra();
  irAFraccion(f);
}
$("letra-menos").addEventListener("click", () => cambiarLetra(-0.1));
$("letra-mas").addEventListener("click", () => cambiarLetra(0.1));

async function abrirEPUBLibro(buffer) {
  ep = await Libros.abrirEPUB(buffer);
  total = ep.spine.length;
  if (!total) throw new Error("Este EPUB no tiene capítulos que pueda mostrar.");
  $("aj-epub").hidden = false;
  aplicarLetra();
  // largo de cada capítulo (para calcular el avance); se guarda para la próxima vez
  const info = await Libros.dbLeer("libroinfo:" + idLibro).catch(() => null);
  if (info && info.largos && info.largos.length === total) largos = info.largos;
  else {
    largos = [];
    for (const ruta of ep.spine) {
      const t = await ep.leerTxt(ruta) || "";
      largos.push(Math.max(1, t.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").length));
    }
    Libros.dbGuardar("libroinfo:" + idLibro, { largos }).catch(() => {});
  }
  if (ep.toc.length) prepararIndice(ep.toc.map(x => ({ t: x.t, nivel: x.nivel, ir: () => mostrarCapitulo(x.cap, 0), clave: x.cap })));
  const pos = posGuardada();
  await mostrarCapitulo(Math.min(total - 1, pos.c || 0), pos.f || 0);
}

function nombreCap(i) {
  const t = ep.toc.filter(x => x.cap <= i && x.nivel === 0).pop() || ep.toc.filter(x => x.cap <= i).pop();
  return t ? t.t : "Capítulo " + (i + 1);
}

async function mostrarCapitulo(i, f) {
  cap = Math.max(0, Math.min(total - 1, i));
  const ruta = ep.spine[cap];
  const txt = await ep.leerTxt(ruta) || "";
  let doc = new DOMParser().parseFromString(txt, "application/xhtml+xml");
  if (doc.getElementsByTagName("parsererror").length || !doc.body) doc = new DOMParser().parseFromString(txt, "text/html");
  const cuerpo = doc.body || doc.documentElement;
  // fuera lo que no es texto (scripts, estilos del libro, formularios)
  cuerpo.querySelectorAll("script, style, link, iframe, object, embed, form, input, button").forEach(x => x.remove());
  cuerpo.querySelectorAll("*").forEach(el => {
    [...el.attributes].forEach(a => { if (/^on/i.test(a.name) || a.name === "style" || a.name === "class" || a.name === "align") el.removeAttribute(a.name); });
  });
  // imágenes desde el EPUB
  urlsImg.forEach(u => URL.revokeObjectURL(u)); urlsImg = [];
  for (const img of cuerpo.querySelectorAll("img, image")) {
    const attr = img.tagName.toLowerCase() === "img" ? "src" : (img.hasAttribute("href") ? "href" : "xlink:href");
    const src = img.getAttribute(attr) || img.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    const r = Libros.resolver(ruta, src);
    const f2 = ep.zip.file(r);
    if (f2) { const u = URL.createObjectURL(await f2.async("blob")); urlsImg.push(u); img.setAttribute(attr === "xlink:href" ? "href" : attr, u); if (attr === "xlink:href") img.setAttributeNS("http://www.w3.org/1999/xlink", "href", u); }
    else img.remove();
  }
  const art = $("epub");
  art.innerHTML = "";
  if (cap > 0) art.appendChild(botonesCap(true));
  const cont = document.createElement("div");
  cont.className = "epub-texto";
  [...cuerpo.childNodes].forEach(n => cont.appendChild(document.importNode(n, true)));
  art.appendChild(cont);
  art.appendChild(botonesCap(false));
  // enlaces: los de afuera se abren aparte; los internos van al capítulo
  art.querySelectorAll("a[href]").forEach(a => {
    const h = a.getAttribute("href");
    if (/^https?:/i.test(h)) { a.target = "_blank"; a.rel = "noopener"; return; }
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const destino = Libros.resolver(ruta, h);
      const k = ep.spine.indexOf(destino);
      const ancla = (h.split("#")[1] || "");
      const irAncla = () => { const el = ancla && document.getElementById(ancla); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70 }); };
      if (k >= 0 && k !== cap) mostrarCapitulo(k, 0).then(irAncla); else irAncla();
    });
  });
  marcarIndice(cap);
  if (window.alPintarCapitulo) window.alPintarCapitulo();
  // espera a que se acomoden las imágenes para ubicar la posición
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  irAFraccion(f || 0);
  seguirEPUB();
}

function botonesCap(arriba) {
  const d = document.createElement("div");
  d.className = "nav-cap" + (arriba ? " arriba" : "");
  if (arriba) {
    const b = document.createElement("button");
    b.textContent = "‹ " + nombreCap(cap - 1);
    b.addEventListener("click", () => mostrarCapitulo(cap - 1, 0.999));
    d.appendChild(b);
  } else if (cap < total - 1) {
    const b = document.createElement("button");
    b.innerHTML = "Siguiente ›<small></small>";
    b.querySelector("small").textContent = nombreCap(cap + 1);
    b.addEventListener("click", () => mostrarCapitulo(cap + 1, 0));
    d.appendChild(b);
  } else {
    const b = document.createElement("button");
    b.textContent = "Fin del libro · Volver a la biblioteca";
    b.addEventListener("click", async () => { forzarRegistro(); await guardarYa(); location.href = "libros.html"; });
    d.appendChild(b);
  }
  return d;
}

function fraccionCap() {
  const art = $("epub");
  const alto = art.scrollHeight - window.innerHeight + 80;
  return alto > 0 ? Math.max(0, Math.min(1, window.scrollY / alto)) : 1;
}
function irAFraccion(f) {
  const alto = $("epub").scrollHeight - window.innerHeight + 80;
  window.scrollTo({ top: Math.max(0, f * alto) });
}
function seguirEPUB() {
  if (!ep) return;
  const f = fraccionCap();
  const todo = largos.reduce((a, b) => a + b, 0);
  const antes = largos.slice(0, cap).reduce((a, b) => a + b, 0);
  let av = (antes + f * largos[cap]) / todo;
  if (cap === total - 1 && f > 0.97) av = 1;
  registrar({ c: cap, f: Math.round(f * 1000) / 1000 }, av, nombreCap(cap) + " · " + Math.round(av * 100) + "%");
}

// ==========================================================
//  ÍNDICE (marcadores del PDF o tabla de contenidos del EPUB)
// ==========================================================
let itemsIndice = [];
function prepararIndice(items) {
  itemsIndice = items;
  const lista = $("lista-indice");
  lista.innerHTML = "";
  items.forEach(it => {
    const b = document.createElement("button");
    b.textContent = it.t;
    if (it.nivel) b.classList.add("sub");
    b.addEventListener("click", () => { cerrarHojas(); it.ir(); });
    lista.appendChild(b);
  });
  $("btn-indice").hidden = false;
}
function marcarIndice(clave) {
  let activo = -1;
  itemsIndice.forEach((it, i) => { if (it.clave <= clave) activo = i; });
  [...$("lista-indice").children].forEach((b, i) => b.classList.toggle("activo", i === activo));
}
$("btn-indice").addEventListener("click", () => {
  abrirHoja("hoja-indice");
  const a = $("lista-indice").querySelector(".activo");
  if (a) a.scrollIntoView({ block: "center" });
});

// ==========================================================
//  PARA LOS APUNTES: marcas de página y saltar a ellas
// ==========================================================
window.LectorAPI = {
  // texto de la marca del lugar actual: «p. 45» (PDF) o «Cap. 3 · 40%» (EPUB)
  marca() {
    if (tipo === "pdf") return pdf ? "p. " + pdfActual : null;
    if (tipo === "epub") return ep ? "Cap. " + (cap + 1) + " · " + Math.round(ultimoAv * 100) + "%" : null;
    return null;
  },
  ir(txt) {
    txt = String(txt || "");
    const p = txt.match(/^p\.?\s*(\d+)/i);
    if (p && tipo === "pdf") { irAPagina(Number(p[1])); return true; }
    const c = txt.match(/Cap\.?\s*(\d+)(?:\s*·\s*(\d+)\s*%)?/i);
    if (c && tipo === "epub" && ep) {
      const i = Math.max(0, Math.min(total - 1, Number(c[1]) - 1));
      let f = 0;
      if (c[2] != null) {
        // el porcentaje es del libro entero: se convierte en la posición dentro del capítulo
        const todo = largos.reduce((x, y) => x + y, 0), antes = largos.slice(0, i).reduce((x, y) => x + y, 0);
        f = Math.max(0, Math.min(1, (Number(c[2]) / 100 * todo - antes) / largos[i]));
      }
      if (i !== cap) mostrarCapitulo(i, f); else irAFraccion(f);
      return true;
    }
    return false;
  }
};

// ==========================================================
//  APUNTES DE ESTE LIBRO
// ==========================================================
async function pintarApuntesDelLibro() {
  let indice = {}, carpetas = {};
  try { indice = JSON.parse(localStorage.getItem("miDiario.apuntes.indice")) || {}; } catch (e) {}
  try { carpetas = JSON.parse(localStorage.getItem("miDiario.apuntes.carpetas")) || {}; } catch (e) {}
  const filas = [];
  for (const [id, a] of Object.entries(indice)) {
    if (!a || a.borrado) continue;
    const arriba = a.v === "libro:" + idLibro;
    let marcas = 0, citas = 0;
    const c = await Libros.dbLeer("apunte:" + id).catch(() => null);
    (c && c.b || []).forEach(b => {
      if (b.t === "q" && b.id === idLibro) citas++;
      (b.r || []).forEach(r => { if (r[1] === "a" && r[2] && r[2].id === idLibro) citas++; });
      if (arriba) (b.r || []).forEach(r => { if ((r[1] || "").includes("t")) marcas++; });
    });
    if (!arriba && !citas) continue;
    const det = [];
    if (arriba) det.push("Libro arriba" + (marcas ? " · " + marcas + (marcas === 1 ? " marca" : " marcas") + " de página" : ""));
    if (citas) det.push(citas + (citas === 1 ? " cita" : " citas") + " de este libro");
    const ca = carpetas[a.ca];
    filas.push({ id, ti: a.ti || "Sin título", det: det.join(" · "), ca: ca && !ca.borrado ? ca.n : "", t: a.t || 0 });
  }
  filas.sort((x, y) => y.t - x.t);
  const cont = $("lista-apuntes-libro");
  cont.innerHTML = filas.length ? "" : '<p class="sb-lugar">Todavía no hay apuntes de este libro. Para tener el libro arriba de un apunte, en el apunte toca «Más opciones» y elige el libro.</p>';
  filas.forEach(f => {
    const b = document.createElement("button");
    b.innerHTML = "<span></span><small></small>";
    b.querySelector("span").textContent = f.ti;
    b.querySelector("small").textContent = (f.ca ? f.ca + " · " : "") + f.det;
    b.addEventListener("click", async () => { forzarRegistro(); await guardarYa(); location.href = "apuntes.html#" + new URLSearchParams({ a: f.id }); });
    cont.appendChild(b);
  });
}
$("btn-apuntes").addEventListener("click", async () => { await pintarApuntesDelLibro(); abrirHoja("hoja-apuntes-libro"); });

// ==========================================================
//  INICIO
// ==========================================================
(async function iniciar() {
  libro = Libros.datos.libros.find(l => l.id === idLibro);
  if (!libro) { location.replace("libros.html"); return; }
  tipo = libro.tipo;
  $("titulo").textContent = libro.n;
  document.title = libro.n + " · Mi Diario";
  // primero trae dónde ibas en otro aparato (si hay internet, sin hacer esperar mucho)
  if (Nube.activa() && navigator.onLine) await Promise.race([Libros.sincronizar().catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
  const e = Libros.estado(idLibro);
  if (e.estado === "porleer") Libros.cambiar(idLibro, { estado: "leyendo" });
  try {
    const buf = await Libros.archivo(idLibro);
    if (!buf) { aviso("Este libro ya no está en el celular."); setTimeout(() => location.replace("libros.html"), 1500); return; }
    if (tipo === "pdf") {
      $("pdf").hidden = false;
      await abrirPDF(buf);
      forzarRegistro = seguirPDF;
      window.addEventListener("scroll", () => requestAnimationFrame(seguirPDF), { passive: true });
      $("pdf").addEventListener("click", alternarInmersivo);
      let tRes;
      window.addEventListener("resize", () => { clearTimeout(tRes); tRes = setTimeout(() => cambiarZoom(zoom), 300); });
    } else {
      $("epub").hidden = false;
      await abrirEPUBLibro(buf);
      forzarRegistro = seguirEPUB;
      window.addEventListener("scroll", () => requestAnimationFrame(seguirEPUB), { passive: true });
      $("epub").addEventListener("click", alternarInmersivo);
    }
    $("cargando").hidden = true;
    $("pie").hidden = false;
    if (window.SB) window.SB.alAbrir();
  } catch (err) {
    $("cargando").textContent = err.message || "No pude abrir este libro.";
  }
})();
