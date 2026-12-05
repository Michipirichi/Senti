// ===== Mi Diario — Apuntes (carpetas, series y editor) =====
const $ = (id) => document.getElementById(id);

// ---------- Sesión ----------
try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

// ---------- Almacenamiento ----------
function abrirDB() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open("miDiario", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("datos");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function dbLeer(k) {
  const db = await abrirDB();
  return new Promise((ok, mal) => { const r = db.transaction("datos").objectStore("datos").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
}
async function dbGuardar(k, v) {
  const db = await abrirDB();
  return new Promise((ok, mal) => { const t = db.transaction("datos", "readwrite"); t.objectStore("datos").put(v, k); t.oncomplete = () => ok(); t.onerror = () => mal(t.error); });
}
const leerLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const guardarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const K_CARPETAS = "miDiario.apuntes.carpetas", K_INDICE = "miDiario.apuntes.indice",
      K_PEND = "miDiario.apuntes.pendientes", K_CONOC = "miDiario.apuntes.conocidos";
let carpetas = leerLS(K_CARPETAS, {});     // id -> { n, c, tipo, padre, o, t, borrado }
let indice = leerLS(K_INDICE, {});         // id -> { ti, ca, o, v, doc, t, res, borrado }
let pendientes = leerLS(K_PEND, {});       // id -> true (contenido por subir)
let conocidos = leerLS(K_CONOC, {});       // id -> t del contenido que tengo
const guardarTodo = () => { guardarLS(K_CARPETAS, carpetas); guardarLS(K_INDICE, indice); guardarLS(K_PEND, pendientes); guardarLS(K_CONOC, conocidos); };
const vivo = (x) => x && !x.borrado;
const nuevoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// Fecha de un cambio: siempre posterior a la versión sobre la que se hizo, aunque el reloj del celular esté atrasado
const ahoraT = (prev) => Math.max(Date.now(), ((prev && prev.t) || 0) + 1);

// ---------- Aviso y estado ----------
let tAviso;
function aviso(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("show"), 2000); }
function estado(e) { $("estado-sync").className = "estado-sync " + (e || ""); }

// ---------- Bloques <-> HTML ----------
// Bloques: [{ t: 'p' | 'h' (título) | 'h3' (subtítulo) | 'ul' | 'ol', r: [[texto, 'bif']] }]  b = negrita, i = cursiva, t = minuto del video
// Color (uno): f = fucsia, r = rosa, l = lila, d = denim, p = polar, m = menta · Tamaño: s = pequeña, g = grande
const esc = (s) => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const COLORES_TEXTO = [
  { k: "f", n: "Fucsia", claro: "#d8487a", oscuro: "#f27aa6" },
  { k: "r", n: "Rosa", claro: "#d9727f", oscuro: "#f3a0ad" },
  { k: "l", n: "Lila", claro: "#a66aa2", oscuro: "#cca1c9" },
  { k: "d", n: "Denim", claro: "#5f73a8", oscuro: "#a9b6d6" },
  { k: "p", n: "Polar", claro: "#5b8fb8", oscuro: "#bed1e3" },
  { k: "m", n: "Menta", claro: "#4e9a7b", oscuro: "#bfdccf" }
];
const LETRAS_COLOR = COLORES_TEXTO.map(c => c.k).join("");
const colorDe = (fl) => [...(fl || "")].find(ch => LETRAS_COLOR.includes(ch)) || "";
const tamanoDe = (fl) => (fl || "").includes("s") ? "s" : (fl || "").includes("g") ? "g" : "";
function runsHTML(r) {
  return (r || []).map(([x, fl, d]) => {
    fl = fl || "";
    if (fl === "c") return htmlCitaIn(x, d);
    if (fl === "a") return htmlCitaAutor(x, d);
    // los espacios al inicio o seguidos se conservan (sirven para sangrar)
    let h = fl.includes("t") ? esc(x) : esc(x).replace(/(^| ) /g, "$1\u00a0").replace(/(^|\u00a0) /g, "$1\u00a0");
    if (fl.includes("t")) return `<span class="min" contenteditable="false">${h}</span>`;
    const c = colorDe(fl), z = tamanoDe(fl);
    if (c || z) h = `<span class="${[c && "tc-" + c, z && "tz-" + z].filter(Boolean).join(" ")}">${h}</span>`;
    if (fl.includes("i")) h = `<i>${h}</i>`;
    if (fl.includes("b")) h = `<b>${h}</b>`;
    return h;
  }).join("");
}
// Citas dentro del texto (son un "run" más del párrafo, con sus datos en el tercer elemento):
//   bíblica: ["Mateo 11:28", "c", { v: "NTV", x: "texto" }]  → se abre dentro de la frase
//   de un autor: ["C. S. Lewis", "a", { x: "texto", l: libro, id, lu: lugar, c: color, p: posición }]  → se abre debajo del párrafo
const escAttr = (x) => esc(String(x || "")).replace(/"/g, "&quot;");
const escA = escAttr;
const COLORES_SUBRAYADO = ["#f3a0ad", "#bed1e3", "#92a1c3", "#cca1c9", "#bfdccf"];
function datosCita(o) { const d = {}; if (o.v) d.v = String(o.v); d.x = String(o.x || ""); return d; }
function datosAutor(o) {
  const d = { x: String(o.x || "") };
  ["l", "id", "lu", "p"].forEach(k => { if (o[k]) d[k] = String(o[k]); });
  if (Number(o.c)) d.c = Number(o.c);
  return d;
}
function htmlCitaIn(ref, d) {
  d = d || {};
  return `<span class="ci" contenteditable="false" data-v="${escAttr(d.v)}" data-x="${escAttr(d.x)}">` +
    `<span class="ref">${esc(ref)}</span>${d.v ? `<span class="ver">${esc(d.v)}</span>` : ""}` +
    `<span class="cx">“${esc(d.x || "")}”</span><span class="quitar" role="button" aria-label="Quitar la cita">×</span></span>`;
}
function htmlCitaAutor(nombre, d) {
  return `<span class="ca" contenteditable="false" data-d="${escAttr(JSON.stringify(datosAutor(d || {})))}" style="--cl:${COLORES_SUBRAYADO[Number((d || {}).c) || 0]}">` +
    `<span class="ref">${esc(nombre)}</span></span>`;
}
// Los apuntes antiguos tienen la cita como bloque aparte: pasa a ser un párrafo con la cita adentro
const textoDe = (b) => (b.r || []).map(r => r[0]).join("");
function normalizar(bloques) {
  return (bloques || []).map(b => {
    if (b.t === "c") return { t: "p", r: [[b.ref || "Cita", "c", datosCita({ v: b.v, x: textoDe(b) })]] };
    if (b.t === "q") return { t: "p", r: [[b.l || "Libro", "a", datosAutor({ x: textoDe(b), l: b.l, id: b.id, lu: b.lu, c: b.c, p: b.p })]] };
    return b;
  });
}
// Alineación del párrafo: "c" centrado, "r" derecha, "j" justificado (sin nada = izquierda)
const ALINEACION = { c: "center", r: "right", j: "justify" };
const estiloAl = (al) => ALINEACION[al] ? ` style="text-align:${ALINEACION[al]}"` : "";
function alDe(el) {
  const v = el && el.nodeType === 1 ? (el.style.textAlign || el.getAttribute("align") || "").toLowerCase() : "";
  return v === "center" ? "c" : v === "right" || v === "end" ? "r" : v === "justify" ? "j" : "";
}
const conAl = (b, el) => { const al = alDe(el); if (al) b.al = al; return b; };
function bloquesAHTML(bloques) {
  let s = "", lista = null;
  normalizar(bloques).forEach(b => {
    if (b.t === "ul" || b.t === "ol") {
      if (lista !== b.t) { if (lista) s += `</${lista}>`; s += `<${b.t}>`; lista = b.t; }
      s += `<li${estiloAl(b.al)}>${runsHTML(b.r) || "<br>"}</li>`;
      return;
    }
    if (lista) { s += `</${lista}>`; lista = null; }
    const tag = b.t === "h" ? "h2" : b.t === "h3" ? "h3" : "div";
    s += `<${tag}${estiloAl(b.al)}>${runsHTML(b.r) || "<br>"}</${tag}>`;
  });
  if (lista) s += `</${lista}>`;
  return s;
}

const BLOQUE = new Set(["DIV", "P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "BLOCKQUOTE", "LI"]);
// Colores: cualquier color con tinte (también lo pegado de otras apps) pasa al más parecido de la paleta
const aRGB = (c) => {
  c = String(c || "").trim();
  let m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  m = c.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
  if (m && (m[4] == null || +m[4] > 0.3)) return [+m[1], +m[2], +m[3]];
  return null;
};
const PALETA_RGB = COLORES_TEXTO.flatMap(c => [[c.k, aRGB(c.claro)], [c.k, aRGB(c.oscuro)]]);
function letraColor(css, normal) {
  const v = aRGB(css);
  if (!v || (normal && v.join() === normal.join())) return "";
  if (Math.max(...v) - Math.min(...v) < 28) return "";   // negro, gris o blanco: sin color
  let mejor = "", dist = Infinity;
  PALETA_RGB.forEach(([k, p]) => {
    const d = (v[0] - p[0]) ** 2 * 2 + (v[1] - p[1]) ** 2 * 4 + (v[2] - p[2]) ** 2 * 3;
    if (d < dist) { dist = d; mejor = k; }
  });
  return mejor;
}
let colorNormal = null, tamanoBase = 16;
function agregarRuns(nodo, r, esTitulo) {
  const empujar = (x, fl) => {
    if (!x) return;
    if (r.length && r[r.length - 1][1] === fl) r[r.length - 1][0] += x; else r.push([x, fl]);
  };
  const recorrer = (n) => {
    if (n.nodeType === 3) {
      const el = n.parentElement;
      const cs = getComputedStyle(el);
      const z = parseFloat(cs.fontSize) / tamanoBase;
      const fl = (!esTitulo && (parseInt(cs.fontWeight, 10) >= 600) ? "b" : "") +
                 (cs.fontStyle === "italic" ? "i" : "") +
                 (el.closest(".fuc") ? "f" : letraColor(cs.color, colorNormal)) +
                 (esTitulo ? "" : z < 0.93 ? "s" : z > 1.12 ? "g" : "");
      empujar(n.nodeValue.replace(/ /g, " "), fl);
    } else if (n.nodeType === 1) {
      if (n.tagName === "BR") { empujar("\n", ""); return; }
      if (n.classList && n.classList.contains("ci")) {   // cita bíblica en la frase
        r.push([(n.querySelector(".ref") || n).textContent, "c", datosCita({ v: n.dataset.v, x: n.dataset.x })]);
        return;
      }
      if (n.classList && n.classList.contains("ca")) {   // cita de un autor
        let d = {}; try { d = JSON.parse(n.dataset.d || "{}"); } catch (e) {}
        r.push([(n.querySelector(".ref") || n).textContent, "a", datosAutor(d)]);
        return;
      }
      if (n.classList && n.classList.contains("ca-abierta")) return;   // la cita abierta es solo para leer
      if (n.classList && n.classList.contains("min")) {   // marca de minuto del video
        r.push([n.textContent, "t"]);
        return;
      }
      n.childNodes.forEach(recorrer);
    }
  };
  // los bloques (párrafos, títulos, ítems) se recorren por dentro; lo demás (negrita, marcas de minuto…) entero
  if (nodo.nodeType === 1 && BLOQUE.has(nodo.tagName)) nodo.childNodes.forEach(recorrer); else recorrer(nodo);
}
// Una cita nunca va dentro de una negrita, color o tamaño (pasa al pegar texto con formato)
function sacarCita(cita, raiz) {
  let p = cita.parentNode;
  while (p && p !== raiz && !BLOQUE.has(p.tagName)) {
    const resto = p.cloneNode(false);
    while (cita.nextSibling) resto.appendChild(cita.nextSibling);
    p.after(cita);
    if (resto.textContent) cita.after(resto);
    if (!p.textContent && !p.querySelector("br,.min")) p.remove();
    p = cita.parentNode;
  }
}
function htmlABloques(raiz) {
  const csR = getComputedStyle(raiz);
  colorNormal = aRGB(csR.color);
  tamanoBase = parseFloat(csR.fontSize) || 16;
  const out = [];
  const contenedor = (cont) => {
    let actual = null;
    const cerrar = () => { if (actual) { out.push(actual); actual = null; } };
    cont.childNodes.forEach(n => {
      const tag = n.nodeType === 1 ? n.tagName : "";
      if (n.nodeType === 1 && n.classList.contains("ca-abierta")) return;   // cita de autor abierta: solo para leer
      if (n.nodeType === 3 || (n.nodeType === 1 && !BLOQUE.has(tag))) {
        if (!actual) actual = { t: "p", r: [] };
        if (tag === "BR") { cerrar(); return; }
        agregarRuns(n, actual.r, false);
      } else if (tag === "UL" || tag === "OL") {
        cerrar();
        [...n.children].filter(li => li.tagName === "LI").forEach(li => {
          const b = { t: tag === "OL" ? "ol" : "ul", r: [] };
          agregarRuns(li, b.r, false);
          out.push(conAl(b, li));
        });
      } else if (/^H[1-6]$/.test(tag)) {
        cerrar();
        const b = { t: /^H[12]$/.test(tag) ? "h" : "h3", r: [] }; agregarRuns(n, b.r, true); out.push(conAl(b, n));
      } else {
        cerrar();
        if ([...n.childNodes].some(c => c.nodeType === 1 && BLOQUE.has(c.tagName))) contenedor(n);
        else { const b = { t: "p", r: [] }; agregarRuns(n, b.r, false); out.push(conAl(b, n)); }
      }
    });
    cerrar();
  };
  contenedor(raiz);
  // los saltos de línea dentro de un bloque se convierten en bloques aparte
  const final = [];
  out.forEach(b => {
    const r = b.r.map(x => x.slice());
    while (r.length && /\n$/.test(r[r.length - 1][0])) { r[r.length - 1][0] = r[r.length - 1][0].replace(/\n+$/, ""); if (!r[r.length - 1][0]) r.pop(); }
    const nuevo = () => (b.al ? { t: b.t, r: [], al: b.al } : { t: b.t, r: [] });
    let act = nuevo();
    r.forEach(([x, fl, d]) => {
      if (d) { act.r.push([x, fl, d]); return; }   // las citas no se cortan
      const partes = x.split("\n");
      partes.forEach((p, i) => {
        if (i > 0) { final.push(act); act = nuevo(); }
        if (p) act.r.push([p, fl]);
      });
    });
    final.push(act);
  });
  // quita líneas vacías al final
  while (final.length && !final[final.length - 1].r.length) final.pop();
  return final;
}
const textoPlano = (bloques) => (bloques || []).map(b => (b.t === "c" ? b.ref + " " : b.t === "q" ? (b.l || "") + " " : "") + (b.r || []).map(r => r[0] + (r[2] && r[2].x ? " " + r[2].x : "")).join("")).join(" ").replace(/\s+/g, " ").trim();

// ---------- Sincronización con Google ----------
let tSync = null, sincronizando = false, otraVez = false, avisado = false;
function programarSync(ms) {
  estado(Nube.activa() ? "pendiente" : "");
  if (!Nube.activa()) return;
  clearTimeout(tSync);
  tSync = setTimeout(sincronizar, ms == null ? 3000 : ms);
}
async function sincronizar() {
  if (!Nube.activa()) return;
  if (sincronizando) { otraVez = true; return; }
  sincronizando = true;
  await guardarEditor();
  try {
    const apuntes = {};
    for (const id of Object.keys(indice)) {
      const a = indice[id];
      apuntes[id] = a.borrado ? { borrado: true, t: a.t } : { ti: a.ti, ca: a.ca, o: a.o, v: a.v, t: a.t };
      if (pendientes[id] && !a.borrado) {
        const c = await dbLeer("apunte:" + id);
        if (c) apuntes[id].b = c.b;
      }
    }
    const enviados = Object.keys(pendientes).map(id => [id, indice[id] ? indice[id].t : 0]);
    const r = await Nube.llamar("apuntes.sincronizar", { carpetas, apuntes, conocidos });

    // carpetas: gana la más reciente
    Object.entries(r.carpetas || {}).forEach(([id, c]) => {
      if (!carpetas[id] || (c.t || 0) > (carpetas[id].t || 0)) carpetas[id] = c;
    });
    // índice de apuntes
    Object.entries(r.apuntes || {}).forEach(([id, a]) => {
      const loc = indice[id];
      if (!loc || (a.t || 0) > (loc.t || 0)) indice[id] = Object.assign({ res: loc ? loc.res : "" }, a);
      else if (loc && !loc.borrado) { loc.doc = a.doc || loc.doc; loc.tab = a.tab || ""; }
    });
    // contenidos nuevos (de otro dispositivo o editados en Docs)
    for (const [id, b] of Object.entries(r.contenidos || {})) {
      const t = indice[id] ? indice[id].t : Date.now();
      if (pendientes[id] && abierto === id && editorSucio) continue;   // estás escribiendo: gana lo tuyo
      // si llega vacío y aquí tiene contenido, se queda lo que tienes (nunca borrar por un error de Docs)
      if (!textoPlano(b).trim() && !b.some(x => x.t === "c" || x.t === "q")) {
        const loc = await dbLeer("apunte:" + id);
        if (loc && loc.b && (textoPlano(loc.b).trim() || loc.b.some(x => x.t === "c" || x.t === "q"))) continue;
      }
      await dbGuardar("apunte:" + id, { b, t });
      conocidos[id] = t;
      if (indice[id]) indice[id].res = textoPlano(b).slice(0, 160);
      if (abierto === id) pintarEditorDesde(b);
    }
    // lo enviado que el servidor aceptó ya no está pendiente
    enviados.forEach(([id, t]) => {
      const srv = r.apuntes && r.apuntes[id];
      if (srv && (srv.t || 0) >= t && indice[id] && indice[id].t === t) { delete pendientes[id]; conocidos[id] = t; }
    });
    guardarTodo();
    const errs = Object.values(r.errores || {});
    if (errs.length) { estado("error"); if (!avisado) { aviso("Docs: " + errs[0]); avisado = true; } }
    else { estado("ok"); avisado = false; }
    if (abierto && indice[abierto]) {
      $("ed-titulo").value = document.activeElement === $("ed-titulo") ? $("ed-titulo").value : indice[abierto].ti;
      actualizarHojaApunte();
    } else render();
  } catch (e) {
    estado("error");
    if (!avisado) {
      aviso(e.sinConexion ? "Sin conexión: tus apuntes se respaldarán después"
        : /desconocida/i.test(e.message) ? "Falta actualizar el script de Google para guardar apuntes en Docs"
        : "No se pudieron respaldar los apuntes: " + e.message);
      avisado = true;
    }
  } finally {
    sincronizando = false;
    if (otraVez) { otraVez = false; programarSync(500); }
  }
}
window.addEventListener("online", () => programarSync(500));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { guardarEditor().then(() => { if (Object.keys(pendientes).length) sincronizar(); }); }
  else programarSync(300);
});

// ---------- Navegación ----------
function ruta() { const p = new URLSearchParams(location.hash.slice(1)); return { c: p.get("c"), a: p.get("a"), b: p.has("buscar") }; }
function ir(h) { location.hash = h ? "#" + new URLSearchParams(h) : ""; }
window.addEventListener("hashchange", async () => { await cerrarEditor(); render(); });
$("btn-atras").addEventListener("click", async () => {
  const r = ruta();
  if (r.b) history.back();
  else if (r.a) { const a = indice[r.a]; ir(a && a.ca ? { c: a.ca } : null); }
  else if (r.c) { const c = carpetas[r.c]; ir(c && c.padre ? { c: c.padre } : null); }
  else location.href = "index.html";
});

const COLORES = ["var(--k0)", "var(--k1)", "var(--k2)", "var(--k3)", "var(--k4)", "var(--k5)"];
const ICONO_CARPETA = '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const ICONO_SERIE = '<svg viewBox="0 0 24 24"><rect x="4" y="7" width="14" height="13" rx="2"/><path d="M7 4h12a1 1 0 0 1 1 1v12"/><path d="M10 11l4 2.5-4 2.5z"/></svg>';
const fecha = (t) => new Date(t).toLocaleDateString("es-CL", { day: "numeric", month: "short" });

function hijosDe(padre) {
  return Object.entries(carpetas).filter(([, c]) => vivo(c) && (c.padre || "") === (padre || ""))
    .sort(([, a], [, b]) => (a.o - b.o) || a.n.localeCompare(b.n));
}
function apuntesDe(ca, porOrden) {
  return Object.entries(indice).filter(([, a]) => vivo(a) && (a.ca || "") === (ca || ""))
    .sort(([, a], [, b]) => porOrden ? (a.o - b.o) || (a.t - b.t) : b.t - a.t);
}

function render() {
  const r = ruta();
  $("v-buscar").hidden = true;
  $("btn-buscar").hidden = !!r.a;
  if (r.a) return abrirEditor(r.a);
  if (r.b) return abrirBuscador();
  $("v-editor").hidden = true;
  $("btn-mas").hidden = true;
  const v = $("v-lista");
  v.hidden = false;
  v.innerHTML = "";
  const c = r.c && vivo(carpetas[r.c]) ? carpetas[r.c] : null;
  if (r.c && !c) return ir(null);
  $("titulo-barra").textContent = c ? "" : "";

  if (!c) {
    v.insertAdjacentHTML("beforeend", '<h1 class="titulo-script">Apuntes</h1>');
    v.appendChild(accesoPlanes());
  } else {
    const cab = document.createElement("div");
    cab.className = "cab-carpeta";
    cab.innerHTML = `<span class="punto" style="width:16px;height:16px;border-radius:50%;background:${COLORES[c.c] || COLORES[0]}"></span><div style="flex:1"><div class="tipo-et"></div><h1></h1></div><button class="btn-editar">Editar</button>`;
    cab.querySelector(".tipo-et").textContent = c.tipo === "serie" ? "Serie" : "Carpeta";
    cab.querySelector("h1").textContent = c.n;
    cab.querySelector("button").addEventListener("click", () => abrirHojaCarpeta(r.c));
    v.appendChild(cab);
  }

  // carpetas y series (en la raíz y dentro de una carpeta)
  if (!c || c.tipo === "carpeta") {
    const hijos = hijosDe(r.c);
    if (hijos.length) {
      v.insertAdjacentHTML("beforeend", `<p class="seccion">${c ? "Series" : "Carpetas"}</p>`);
      const g = document.createElement("div");
      g.className = "grilla";
      hijos.forEach(([id, h]) => {
        const n = apuntesDe(id).length + hijosDe(id).length;
        const b = document.createElement("button");
        b.className = "carpeta";
        b.style.background = COLORES[h.c] || COLORES[0];
        b.innerHTML = (h.tipo === "serie" ? ICONO_SERIE : ICONO_CARPETA) + "<div><b></b><br><small></small></div>";
        b.querySelector("b").textContent = h.n;
        b.querySelector("small").textContent = h.tipo === "serie" ? `Serie · ${apuntesDe(id).length} cap.` : `${n} elemento${n === 1 ? "" : "s"}`;
        b.addEventListener("click", () => ir({ c: id }));
        g.appendChild(b);
      });
      v.appendChild(g);
    }
  }

  // apuntes
  const esSerie = c && c.tipo === "serie";
  const lista = apuntesDe(r.c, esSerie);
  if (lista.length) {
    v.insertAdjacentHTML("beforeend", `<p class="seccion">${esSerie ? "Capítulos" : c ? "Apuntes" : "Apuntes sueltos"}</p>`);
    lista.forEach(([id, a], i) => {
      const b = document.createElement("button");
      b.className = "apunte";
      b.innerHTML = `<div class="ap-cab">${esSerie ? `<span class="num" style="background:${COLORES[c.c]}">${i + 1}</span>` : ""}<b></b><span class="fecha"></span></div><div class="resumen"></div>`;
      b.querySelector("b").textContent = a.ti || "Sin título";
      b.querySelector(".fecha").textContent = fecha(a.t);
      b.querySelector(".resumen").textContent = a.res || "";
      b.addEventListener("click", () => ir({ a: id }));
      v.appendChild(b);
    });
  }
  if (!c && !hijosDe("").length && !lista.length) {
    v.insertAdjacentHTML("beforeend", '<p class="vacio">Todavía no tienes apuntes. Crea una carpeta para ordenarlos, por ejemplo «Prédicas», o escribe tu primer apunte.</p>');
  } else if (c && !lista.length && !(c.tipo === "carpeta" && hijosDe(r.c).length)) {
    v.insertAdjacentHTML("beforeend", `<p class="vacio">${esSerie ? "Esta serie todavía no tiene capítulos." : "Esta carpeta está vacía."}</p>`);
  }

  // importar (discreto, al final de la lista)
  const imp = document.createElement("button");
  imp.className = "enlace-importar";
  imp.textContent = "Importar notas…";
  imp.addEventListener("click", () => abrirImportar(r.c || ""));
  v.appendChild(imp);

  // botones flotantes
  const bf = document.createElement("div");
  bf.className = "botones-flotantes";
  const mas = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
  if (!c) bf.innerHTML = `<button class="secundario" data-n="carpeta">${mas}Carpeta</button><button class="principal" data-n="apunte">${mas}Apunte</button>`;
  else if (c.tipo === "carpeta") bf.innerHTML = `<button class="secundario" data-n="serie">${mas}Serie</button><button class="principal" data-n="apunte">${mas}Apunte</button>`;
  else bf.innerHTML = `<button class="principal" data-n="apunte">${mas}Capítulo</button>`;
  bf.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.n === "apunte") crearApunte(r.c || "");
    else abrirHojaCarpeta(null, r.c || "", b.dataset.n);
  }));
  v.appendChild(bf);
}

// Tarjeta "Planes de estudio" (los planes viven dentro de Apuntes)
function accesoPlanes() {
  const a = document.createElement("a");
  a.className = "acceso-planes";
  a.href = "planes.html";
  a.innerHTML = `<span class="ic"><svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M9 9l2 2 4-4M9 15h6"/></svg></span>
    <span><b>Planes de estudio</b><small></small></span>
    <svg class="flecha" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>`;
  let sub = "Tus estudios por días";
  const planes = leerLS("miDiario.planes.indice", []).filter(p => p.publicado !== false);
  if (planes.length === 1) { sub = "Continuar · " + planes[0].nombre; a.href = "planes.html#" + new URLSearchParams({ p: planes[0].id }); }
  else if (planes.length > 1) sub = `${planes.length} planes`;
  a.querySelector("small").textContent = sub;
  return a;
}

// ---------- Buscador (títulos y contenido) ----------
const normal = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
let textos = null;   // id -> texto plano (se arma una vez, desde lo guardado en el celular)
async function cargarTextos() {
  textos = {};
  for (const id of Object.keys(indice)) {
    if (!vivo(indice[id])) continue;
    let c = null;
    try { c = await dbLeer("apunte:" + id); } catch (e) {}
    textos[id] = c ? textoPlano(c.b) : (indice[id].res || "");
  }
}
function rutaDe(ca) {
  const c = carpetas[ca];
  if (!vivo(c)) return { nombre: "Sin carpeta", color: null };
  const p = c.padre && vivo(carpetas[c.padre]) ? carpetas[c.padre].n + " › " : "";
  return { nombre: p + c.n, color: COLORES[c.c] };
}
async function abrirBuscador() {
  $("v-lista").hidden = true; $("v-editor").hidden = true; $("btn-mas").hidden = true;
  $("v-buscar").hidden = false;
  $("titulo-barra").textContent = "Buscar";
  $("buscar-info").textContent = "Escribe al menos 2 letras.";
  $("buscar-texto").focus();
  await cargarTextos();
  buscarApuntes();
}
function marcar(texto, q) {
  // resalta la coincidencia sin importar tildes ni mayúsculas
  const n = normal(texto), i = n.indexOf(q);
  if (i < 0) return esc(texto);
  return esc(texto.slice(0, i)) + "<mark>" + esc(texto.slice(i, i + q.length)) + "</mark>" + esc(texto.slice(i + q.length));
}
function buscarApuntes() {
  const q = normal($("buscar-texto").value.trim());
  const res = $("buscar-res");
  res.innerHTML = "";
  if (q.length < 2 || !textos) { $("buscar-info").textContent = "Escribe al menos 2 letras."; return; }
  const hallados = [];
  Object.entries(indice).forEach(([id, a]) => {
    if (!vivo(a)) return;
    const enTitulo = normal(a.ti).includes(q);
    const t = textos[id] || "";
    const i = normal(t).indexOf(q);
    if (enTitulo || i >= 0) hallados.push({ id, a, enTitulo, i, t });
  });
  // primero los que coinciden en el título, después los más recientes
  hallados.sort((x, y) => (y.enTitulo - x.enTitulo) || (y.a.t - x.a.t));
  $("buscar-info").textContent = hallados.length ? `${hallados.length} apunte${hallados.length > 1 ? "s" : ""}` : "No encontré apuntes con eso.";
  hallados.slice(0, 80).forEach(({ id, a, i, t }) => {
    const b = document.createElement("button");
    b.className = "res-ap";
    const r = rutaDe(a.ca);
    let frag = "";
    if (i >= 0) {
      const ini = Math.max(0, i - 50), fin = Math.min(t.length, i + q.length + 80);
      frag = (ini > 0 ? "…" : "") + marcar(t.slice(ini, fin), q) + (fin < t.length ? "…" : "");
    }
    b.innerHTML = `<div class="ruta">${r.color ? `<span class="punto" style="background:${r.color}"></span>` : ""}<span>${esc(r.nombre)}</span></div><b>${marcar(a.ti || "Sin título", q)}</b>` + (frag ? `<div class="frag">${frag}</div>` : "");
    b.addEventListener("click", () => ir({ a: id }));
    res.appendChild(b);
  });
}
let tBuscar;
$("buscar-texto").addEventListener("input", () => { clearTimeout(tBuscar); tBuscar = setTimeout(buscarApuntes, 200); });
$("btn-buscar").addEventListener("click", () => { if (!ruta().b) location.hash = "#buscar"; });

// ---------- Importar notas ----------
function abrirImportar(ca) {
  const sel = $("imp-destino");
  sel.innerHTML = "";
  const opt = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };
  opt("", "Sin carpeta");
  hijosDe("").forEach(([id, c]) => {
    opt(id, (c.tipo === "serie" ? "▸ " : "") + c.n);
    if (c.tipo === "carpeta") hijosDe(id).forEach(([id2, s2]) => opt(id2, "    ▸ " + s2.n));
  });
  sel.value = ca || "";
  $("imp-lista").innerHTML = "";
  $("imp-enlace").value = "";
  $("velo").hidden = false; $("hoja-importar").hidden = false;
}
function filaImportacion(nombre) {
  const li = document.createElement("li");
  li.innerHTML = '<span></span><span class="va">Importando…</span>';
  li.firstChild.textContent = nombre;
  $("imp-lista").appendChild(li);
  return (ok, msg) => { li.lastChild.className = ok ? "ok" : "mal"; li.lastChild.textContent = msg; };
}
async function guardarImportado(titulo, bloques) {
  const ca = $("imp-destino").value;
  const id = nuevoId("a");
  const enSerie = ca && carpetas[ca] && carpetas[ca].tipo === "serie";
  const o = enSerie ? apuntesDe(ca, true).reduce((m, [, a]) => Math.max(m, a.o || 0), 0) + 1 : 0;
  const t = Date.now();
  indice[id] = { ti: (titulo || "Apunte importado").slice(0, 120), ca, o, v: "", t, res: textoPlano(bloques).slice(0, 160) };
  await dbGuardar("apunte:" + id, { b: bloques, t });
  pendientes[id] = true;
  guardarTodo();
}
const leerBase64 = (archivo) => new Promise((ok, mal) => {
  const fr = new FileReader();
  fr.onload = () => ok(String(fr.result).split(",")[1] || "");
  fr.onerror = () => mal(fr.error);
  fr.readAsDataURL(archivo);
});
function txtABloques(texto) {
  const b = texto.replace(/\r\n?/g, "\n").split("\n").map(l => ({ t: "p", r: l.trim() ? [[l, ""]] : [] }));
  while (b.length && !b[b.length - 1].r.length) b.pop();
  return b;
}
const avisoScript = (e) => /desconocida/i.test(e.message) ? "Falta actualizar el script de Google" : e.sinConexion ? "Sin conexión" : e.message;
$("imp-archivos").addEventListener("change", async () => {
  const archivos = [...$("imp-archivos").files];
  $("imp-archivos").value = "";
  for (const f of archivos) {
    const listo = filaImportacion(f.name);
    try {
      const nombre = f.name.replace(/\.[^.]+$/, "");
      if (/\.txt$/i.test(f.name) || f.type === "text/plain") {
        await guardarImportado(nombre, txtABloques(await f.text()));
      } else {
        if (!Nube.activa()) throw new Error("Los .docx y .doc se convierten con el script de Google");
        if (f.size > 10 * 1024 * 1024) throw new Error("Es muy grande (máximo 10 MB)");
        const r = await Nube.llamar("apuntes.importar", {
          nombre: f.name, tipo: f.type || (/\.doc$/i.test(f.name) ? "application/msword" : ""), datos: await leerBase64(f)
        });
        await guardarImportado(r.titulo || nombre, r.b || []);
      }
      listo(true, "✓ Importado");
    } catch (e) { listo(false, avisoScript(e)); }
  }
  render();
  programarSync(500);
});
$("imp-traer").addEventListener("click", async () => {
  const enlace = $("imp-enlace").value.trim();
  if (!enlace) { $("imp-enlace").focus(); return; }
  const listo = filaImportacion("Google Doc");
  try {
    const r = await Nube.llamar("apuntes.importar", { enlace });
    await guardarImportado(r.titulo, r.b || []);
    listo(true, "✓ " + (r.titulo || "Importado"));
    $("imp-enlace").value = "";
    render();
    programarSync(500);
  } catch (e) { listo(false, avisoScript(e)); }
});
$("imp-cerrar").addEventListener("click", cerrarHojas);

// ---------- Carpetas ----------
let hojaC = null;
function abrirHojaCarpeta(id, padre, tipo) {
  const c = id ? carpetas[id] : { n: "", c: 0, tipo: tipo || "carpeta", padre: padre || "" };
  // por defecto: las carpetas como un Doc con pestañas y las series como un Doc por capítulo
  const modo = c.modo || (id ? "docs" : (c.tipo === "serie" ? "docs" : "pestanas"));
  hojaC = { id, padre: id ? c.padre : padre || "", tipo: c.tipo, color: c.c, modo, modoElegido: !!id };
  $("hc-menu").checked = !!c.menu;
  $("hc-titulo").textContent = id ? (c.tipo === "serie" ? "Editar serie" : "Editar carpeta") : (hojaC.tipo === "serie" ? "Nueva serie" : "Nueva carpeta");
  $("hc-nombre").value = c.n;
  // solo en la raíz se puede elegir carpeta o serie; dentro de una carpeta van series
  $("hc-tipo").hidden = !!id || !!hojaC.padre;
  pintarTipo();
  $("hc-borrar").hidden = !id;
  const cols = $("hc-colores");
  cols.innerHTML = "";
  COLORES.forEach((col, i) => {
    const b = document.createElement("button");
    b.style.background = col;
    b.setAttribute("aria-label", "Color " + (i + 1));
    b.className = i === hojaC.color ? "activo" : "";
    b.addEventListener("click", () => { hojaC.color = i; [...cols.children].forEach((x, j) => x.classList.toggle("activo", j === i)); });
    cols.appendChild(b);
  });
  $("velo").hidden = false;
  $("hoja-carpeta").hidden = false;
  setTimeout(() => $("hc-nombre").focus(), 50);
}
function pintarTipo() {
  if (!hojaC.modoElegido && !hojaC.id) hojaC.modo = hojaC.tipo === "serie" ? "docs" : "pestanas";
  document.querySelectorAll("#hc-modo button").forEach(b => b.classList.toggle("activo", b.dataset.modo === hojaC.modo));
  const hay = hojaC.id && apuntesDe(hojaC.id).length;
  $("hc-modo-ayuda").textContent = (hojaC.modo === "pestanas"
    ? "Un solo Doc con el nombre de la carpeta; cada apunte es una pestaña. Ideal para notas cortas."
    : "Cada apunte es un Doc aparte, con su título arriba. Ideal para apuntes largos.")
    + (hay ? " Si lo cambias, tus apuntes se reorganizan solos en Docs." : "");
  document.querySelectorAll("#hc-tipo button").forEach(b => b.classList.toggle("activo", b.dataset.tipo === hojaC.tipo));
  $("hc-tipo-ayuda").textContent = hojaC.tipo === "serie"
    ? "Una serie guarda los capítulos de un estudio en orden."
    : "Una carpeta puede tener apuntes y series dentro.";
}
document.querySelectorAll("#hc-tipo button").forEach(b => b.addEventListener("click", () => { hojaC.tipo = b.dataset.tipo; pintarTipo(); }));
document.querySelectorAll("#hc-modo button").forEach(b => b.addEventListener("click", () => { hojaC.modo = b.dataset.modo; hojaC.modoElegido = true; pintarTipo(); }));
function cerrarHojas() { ["velo", "hoja-carpeta", "hoja-apunte", "hoja-cita", "hoja-importar"].forEach(x => $(x).hidden = true); }
$("velo").addEventListener("click", cerrarHojas);
$("hc-cancelar").addEventListener("click", cerrarHojas);
$("hc-guardar").addEventListener("click", () => {
  const n = $("hc-nombre").value.trim();
  if (!n) { $("hc-nombre").focus(); return; }
  const id = hojaC.id || nuevoId("c");
  const prev = carpetas[id] || {};
  carpetas[id] = { n, c: hojaC.color || 0, tipo: hojaC.tipo, padre: hojaC.padre, o: prev.o || Date.now() % 1e9,
    modo: hojaC.modo, menu: $("hc-menu").checked, t: ahoraT(prev) };
  guardarTodo();
  cerrarHojas();
  programarSync(800);
  if (!hojaC.id) ir({ c: id }); else render();
});
$("hc-borrar").addEventListener("click", () => {
  const id = hojaC.id;
  if (apuntesDe(id).length || hijosDe(id).length) { aviso("Primero mueve o elimina lo que tiene dentro"); return; }
  if (!confirm(`¿Eliminar «${carpetas[id].n}»?`)) return;
  const padre = carpetas[id].padre;
  carpetas[id] = { borrado: true, t: ahoraT(carpetas[id]) };
  guardarTodo(); cerrarHojas(); programarSync(800);
  ir(padre ? { c: padre } : null);
});

// ---------- Apuntes ----------
async function crearApunte(ca) {
  const id = nuevoId("a");
  const enSerie = ca && carpetas[ca] && carpetas[ca].tipo === "serie";
  const o = enSerie ? apuntesDe(ca, true).reduce((m, [, a]) => Math.max(m, a.o || 0), 0) + 1 : 0;
  indice[id] = { ti: "", ca, o, v: "", t: Date.now(), res: "", nuevo: true };
  await dbGuardar("apunte:" + id, { b: [], t: indice[id].t });
  guardarTodo();
  ir({ a: id });
}

let abierto = null, editorSucio = false, tGuardar = null;
async function abrirEditor(id) {
  const a = indice[id];
  if (!vivo(a)) return ir(null);
  abierto = id;
  $("v-lista").hidden = true;
  $("v-editor").hidden = false;
  $("btn-mas").hidden = false;
  $("titulo-barra").textContent = "";
  const ca = a.ca && carpetas[a.ca];
  const ruta = [];
  if (ca) { if (ca.padre && carpetas[ca.padre]) ruta.push(carpetas[ca.padre].n); ruta.push(ca.n); }
  $("ed-ruta").innerHTML = ca ? `<span class="punto" style="background:${COLORES[ca.c]}"></span><span></span>` : "<span></span>";
  $("ed-ruta").lastChild.textContent = ca ? ruta.join(" › ") + (ca.tipo === "serie" ? ` · Capítulo ${apuntesDe(a.ca, true).findIndex(([x]) => x === id) + 1}` : "") : "Sin carpeta";
  $("ed-titulo").value = a.ti || "";
  let c = null;
  try { c = await dbLeer("apunte:" + id); } catch (e) {}
  if (!c && Nube.activa()) { $("ed-texto").innerHTML = ""; $("ed-texto").setAttribute("data-vacio", "Cargando desde Docs…"); await sincronizar(); try { c = await dbLeer("apunte:" + id); } catch (e) {} }
  $("ed-texto").setAttribute("data-vacio", "Escribe tu apunte…");
  pintarEditorDesde(c ? c.b : []);
  editorSucio = false;
  actualizarHojaApunte();
  pintarVideo(a);
  if (a.nuevo) { delete a.nuevo; guardarTodo(); $("ed-titulo").focus(); }
}
function pintarEditorDesde(b) {
  $("ed-texto").innerHTML = bloquesAHTML(b);
  editorSucio = false;
  reiniciarHistorial();
  pintarIndice();
}

// ---------- Índice: títulos y subtítulos del apunte en un panel a la izquierda ----------
let titulosIndice = [];
function pintarIndice() {
  const ed = $("ed-texto");
  titulosIndice = [...ed.querySelectorAll("h2, h3")].filter(h => h.textContent.trim());
  $("btn-indice").hidden = !abierto || !titulosIndice.length;
  if (!titulosIndice.length) { cerrarIndice(); return; }
  const lista = $("indice-lista");
  lista.innerHTML = "";
  titulosIndice.forEach((h, i) => {
    const b = document.createElement("button");
    b.className = "indice-item" + (h.tagName === "H3" ? " sub" : "");
    b.textContent = h.textContent.trim();
    b.addEventListener("click", () => irATitulo(i));
    lista.appendChild(b);
  });
  marcarTituloActual();
}
function margenSuperior() {
  const barra = document.querySelector(".barra-formato");
  return barra ? barra.getBoundingClientRect().bottom + 10 : 120;
}
function irATitulo(i) {
  const h = titulosIndice[i];
  if (!h) return;
  window.scrollTo({ top: window.scrollY + h.getBoundingClientRect().top - margenSuperior(), behavior: "smooth" });
}
function marcarTituloActual() {
  if ($("indice").hidden) return;
  const lim = margenSuperior() + 24;
  let actual = 0;
  titulosIndice.forEach((h, i) => { if (h.getBoundingClientRect().top <= lim) actual = i; });
  $("indice-lista").querySelectorAll(".indice-item").forEach((b, i) => b.classList.toggle("activo", i === actual));
  const act = $("indice-lista").children[actual];
  if (act) {
    const p = $("indice"), r = act.getBoundingClientRect(), rp = p.getBoundingClientRect();
    if (r.top < rp.top + 30 || r.bottom > rp.bottom - 10) p.scrollTop += r.top - rp.top - 60;
  }
}
function abrirIndice() {
  const top = document.querySelector(".rbar").getBoundingClientRect().bottom;
  $("indice").style.top = Math.round(top) + "px";
  $("indice").hidden = false;
  document.body.classList.add("con-indice");
  $("btn-indice").classList.add("activo");
  marcarTituloActual();
}
function cerrarIndice() {
  $("indice").hidden = true;
  document.body.classList.remove("con-indice");
  $("btn-indice").classList.remove("activo");
}
$("btn-indice").addEventListener("click", () => ($("indice").hidden ? abrirIndice() : cerrarIndice()));
window.addEventListener("scroll", () => { if (!$("indice").hidden) requestAnimationFrame(marcarTituloActual); }, { passive: true });
(() => {   // deslizar el panel hacia la izquierda lo cierra
  let x0 = null, y0 = 0;
  $("indice").addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  $("indice").addEventListener("touchend", e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) cerrarIndice();
  }, { passive: true });
})();
let tIndice;
async function guardarEditor() {
  if (!abierto || !editorSucio) return;
  clearTimeout(tGuardar);
  const id = abierto;
  const b = htmlABloques($("ed-texto"));
  const t = ahoraT(indice[id]);
  editorSucio = false;
  await dbGuardar("apunte:" + id, { b, t });
  if (indice[id]) { indice[id].t = t; indice[id].res = textoPlano(b).slice(0, 160); }
  pendientes[id] = true;
  guardarTodo();
  programarSync();
}
async function cerrarEditor() {
  if (!abierto) return;
  cerrarIndice();
  $("btn-indice").hidden = true;
  await guardarEditor();
  const id = abierto;
  abierto = null;
  quitarReproductor();
  pintarLibro(null);
  const a = indice[id];
  // un apunte sin título y sin texto no se guarda
  if (a && !a.ti && !a.res && !a.doc) { delete indice[id]; delete pendientes[id]; guardarTodo(); }
  else if (Object.keys(pendientes).length) programarSync(300);
}
$("ed-texto").addEventListener("input", () => {
  clearTimeout(tIndice);
  tIndice = setTimeout(pintarIndice, 500);
  clearTimeout(tFoto);
  tFoto = setTimeout(tomarFoto, 600);   // una foto por cada pausa al escribir
  editorSucio = true;
  estado("pendiente");
  clearTimeout(tGuardar);
  tGuardar = setTimeout(guardarEditor, 700);
});
$("ed-titulo").addEventListener("input", () => {
  const a = indice[abierto];
  if (!a) return;
  a.ti = $("ed-titulo").value.trim();
  a.t = ahoraT(a);
  guardarTodo();
  programarSync();
});
$("ed-titulo").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("ed-texto").focus(); } });

// ---------- Video del apunte ----------
function idYouTube(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/);
  return m ? m[1] : null;
}
const aSegundos = (txt) => txt.split(":").map(Number).reduce((s, n) => s * 60 + n, 0);
function aTexto(seg) {
  seg = Math.max(0, Math.floor(seg));
  const h = Math.floor(seg / 3600), m = Math.floor(seg / 60) % 60, s = seg % 60;
  const dos = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(s)}` : `${m}:${dos(s)}`;
}
// Tipos de video: YouTube y Facebook (con minuto automático y salto), Drive (minuto escrito a mano)
function idDrive(url) {
  const m = String(url || "").match(/drive\.google\.com\/(?:file\/d\/|open\?(?:.*&)?id=|uc\?(?:.*&)?id=)([\w-]{20,})/);
  return m ? m[1] : null;
}
const esFacebook = (url) => /(^|\.)(facebook\.com|fb\.watch)\//i.test(String(url || "").replace(/^https?:\/\//, ""));
function tipoVideo(url) {
  if (idYouTube(url)) return "youtube";
  if (idDrive(url)) return "drive";
  if (esFacebook(url)) return "facebook";
  return url ? "otro" : null;
}

// reproductor = { tipo, tiempo(): segundos o null, ir(seg), quitar() }
let reproductor = null, videoActual = null, apiYT = null, apiFB = null;
function cargarApiYouTube() {
  if (apiYT) return apiYT;
  apiYT = new Promise((ok) => {
    if (window.YT && window.YT.Player) return ok();
    window.onYouTubeIframeAPIReady = () => ok();
    const sc = document.createElement("script");
    sc.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(sc);
  });
  return apiYT;
}
function cargarApiFacebook() {
  if (apiFB) return apiFB;
  apiFB = new Promise((ok) => {
    if (window.FB) return ok();
    window.fbAsyncInit = () => { FB.init({ xfbml: false, version: "v19.0" }); ok(); };
    const sc = document.createElement("script");
    sc.src = "https://connect.facebook.net/es_LA/sdk.js";
    sc.async = true;
    document.head.appendChild(sc);
  });
  return apiFB;
}
function quitarReproductor() {
  try { if (reproductor && reproductor.quitar) reproductor.quitar(); } catch (e) {}
  reproductor = null; videoActual = null;
  $("video-marco").className = "video-marco";
  $("video-marco").innerHTML = '<div id="reproductor"></div>';
}
async function pintarVideo(a) {
  pintarLibro(a);
  const url = (a && a.v && !esLibro(a.v)) ? a.v : "";
  const tipo = tipoVideo(url);
  $("btn-agregar-video").hidden = !!(a && a.v);
  $("ed-video").hidden = !url;
  document.querySelector('[data-cmd="minuto"]').hidden = !(tipo === "youtube" || tipo === "facebook" || tipo === "drive");
  if (!url) { quitarReproductor(); return; }
  $("video-enlace").href = url;
  $("video-enlace").textContent = { youtube: "Abrir en YouTube ›", drive: "Abrir en Drive ›", facebook: "Abrir en Facebook ›" }[tipo] || "Abrir video ›";
  $("video-marco").hidden = tipo === "otro" || $("video-plegar").getAttribute("aria-expanded") === "false";
  if (tipo === "otro") { quitarReproductor(); return; }
  if (videoActual === url && reproductor) return;
  quitarReproductor();
  videoActual = url;

  if (tipo === "youtube") {
    await cargarApiYouTube();
    if (videoActual !== url) return;
    const yt = new YT.Player("reproductor", { videoId: idYouTube(url), playerVars: { playsinline: 1, rel: 0, modestbranding: 1 } });
    reproductor = {
      tipo,
      tiempo: () => (yt.getCurrentTime ? yt.getCurrentTime() : null),
      ir: (seg) => { yt.seekTo(seg, true); yt.playVideo(); },
      quitar: () => yt.destroy && yt.destroy()
    };
  } else if (tipo === "drive") {
    // el reproductor de Drive no deja leer ni cambiar el minuto: solo se muestra
    $("video-marco").innerHTML = `<iframe src="https://drive.google.com/file/d/${idDrive(url)}/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
    reproductor = { tipo, tiempo: () => null, ir: null, quitar: () => {} };
  } else if (tipo === "facebook") {
    $("video-marco").classList.add("facebook");
    const caja = document.createElement("div");
    caja.className = "fb-video";
    caja.dataset.href = url;
    caja.dataset.allowfullscreen = "true";
    caja.dataset.width = String(Math.round($("video-marco").clientWidth || 340));
    $("video-marco").innerHTML = "";
    $("video-marco").appendChild(caja);
    reproductor = { tipo, tiempo: () => null, ir: null, quitar: () => {} };
    await cargarApiFacebook();
    if (videoActual !== url) return;
    const listo = (msg) => {
      if (msg.type !== "video" || videoActual !== url) return;
      const fb = msg.instance;
      reproductor = { tipo, tiempo: () => fb.getCurrentPosition(), ir: (seg) => { fb.seek(seg); fb.play(); }, quitar: () => {} };
      FB.Event.unsubscribe("xfbml.ready", listo);
    };
    FB.Event.subscribe("xfbml.ready", listo);
    FB.XFBML.parse($("video-marco"));
  }
}
$("video-plegar").addEventListener("click", () => {
  const abierto = $("video-plegar").getAttribute("aria-expanded") !== "false";
  $("video-plegar").setAttribute("aria-expanded", String(!abierto));
  $("video-marco").hidden = abierto;
});
$("btn-agregar-video").addEventListener("click", () => {
  actualizarHojaApunte();
  $("velo").hidden = false; $("hoja-apunte").hidden = false;
  setTimeout(() => $("ha-video").focus(), 60);
});
// tocar una marca de minuto lleva el video a ese momento
$("ed-texto").addEventListener("click", (e) => {
  const m = e.target.closest(".min");
  if (!m) return;
  e.preventDefault();
  if (abierto && indice[abierto] && esLibro(indice[abierto].v)) { irAMarcaLibro(m.textContent.trim()); return; }
  const seg = aSegundos(m.textContent.trim());
  if (!reproductor) { aviso("Este apunte no tiene un video"); return; }
  if (!reproductor.ir) {
    aviso(reproductor.tipo === "drive" ? "Los videos de Drive no permiten saltar al minuto; la marca queda como referencia" : "El video todavía está cargando");
    return;
  }
  if ($("video-marco").hidden) $("video-plegar").click();
  reproductor.ir(seg);
  const r = $("ed-video").getBoundingClientRect();
  if (r.bottom < 70 || r.top > innerHeight) $("ed-video").scrollIntoView({ behavior: "smooth", block: "start" });
});
function insertarMinuto() {
  if (!reproductor) { aviso("El video todavía está cargando"); return; }
  // guarda dónde estaba el cursor (al escribir el minuto a mano el foco se va)
  const selAntes = getSelection();
  const rangoAntes = selAntes.rangeCount && $("ed-texto").contains(selAntes.anchorNode) ? selAntes.getRangeAt(0).cloneRange() : null;
  let seg = reproductor.tiempo();
  if (seg == null) {
    if (reproductor.tipo !== "drive") { aviso("El video todavía está cargando"); return; }
    const resp = prompt("¿En qué minuto vas? (por ejemplo 12:34)");
    if (resp == null) return;
    const limpio = resp.trim().replace(/[.,]/g, ":");
    if (!/^\d{1,3}(:\d{1,2}){0,2}$/.test(limpio)) { aviso("Escribe el minuto así: 12:34"); return; }
    seg = limpio.includes(":") ? aSegundos(limpio) : Number(limpio) * 60;
    if (rangoAntes) { const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(rangoAntes); }
  }
  const txt = aTexto(seg);
  const ed = $("ed-texto");
  const sel = getSelection();
  let r = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0) : null;
  if (!r) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); }
  r.deleteContents();
  const chip = document.createElement("span");
  chip.className = "min";
  chip.contentEditable = "false";
  chip.textContent = txt;
  const espacio = document.createTextNode("\u00a0");
  r.insertNode(espacio);
  r.insertNode(chip);
  // el cursor queda justo después de la marca, para seguir escribiendo
  const despues = document.createRange();
  despues.setStart(espacio, 1);
  despues.collapse(true);
  sel.removeAllRanges();
  sel.addRange(despues);
  ed.focus();
}

// ---------- Libro del apunte (pantalla dividida) ----------
const esLibro = (v) => /^libro:/.test(v || "");
const idDeLibro = (v) => (esLibro(v) ? v.slice(6) : "");
let libroActual = null;
let altoLibro = Number(localStorage.getItem("miDiario.apuntes.altoLibro")) || Math.round(innerHeight * 0.42);
const marcoLibro = () => $("libro-marco").querySelector("iframe");
const apiLector = () => { try { const f = marcoLibro(); return f && f.contentWindow && f.contentWindow.LectorAPI; } catch (e) { return null; } };

function ajustarSticky() {
  const sec = $("ed-libro");
  $("v-editor").style.setProperty("--alto-libro", (sec.hidden ? 0 : sec.offsetHeight) + "px");
}
function pintarLibro(a) {
  const id = idDeLibro(a && a.v);
  $("ed-libro").hidden = !id;
  document.querySelector('[data-cmd="marca"]').hidden = !id;
  if (!id) { if (libroActual) { $("libro-marco").innerHTML = ""; libroActual = null; } ajustarSticky(); return; }
  const l = Libros.datos.libros.find(x => x.id === id);
  $("libro-nombre").textContent = l ? l.n : "Libro";
  $("libro-cuerpo").hidden = $("libro-plegar").getAttribute("aria-expanded") === "false";
  $("libro-marco").style.height = altoLibro + "px";
  if (libroActual !== id) {
    libroActual = id;
    if (Libros.estaDescargado(id)) {
      $("libro-marco").innerHTML = `<iframe src="lector.html?id=${encodeURIComponent(id)}&embebido=1" title="Libro"></iframe>`;
    } else {
      $("libro-marco").innerHTML = '<div class="libro-falta"><p>Este libro no está en el celular.</p><button>Descargar</button></div>';
      const b = $("libro-marco").querySelector("button");
      b.addEventListener("click", async () => {
        if (!Nube.activa() || !navigator.onLine) { aviso("Para descargarlo necesitas internet"); return; }
        try {
          if (!Libros.datos.libros.length) await Libros.sincronizar();
          await Libros.descargar(id, (av) => { b.textContent = "Descargando… " + Math.round(av * 100) + "%"; });
          libroActual = null;
          pintarLibro(indice[abierto]);
        } catch (e) { b.textContent = "Descargar"; aviso(e.message); }
      });
    }
  }
  requestAnimationFrame(ajustarSticky);
}
$("libro-plegar").addEventListener("click", () => {
  const ab = $("libro-plegar").getAttribute("aria-expanded") !== "false";
  $("libro-plegar").setAttribute("aria-expanded", String(!ab));
  $("libro-cuerpo").hidden = ab;
  ajustarSticky();
});
// arrastrar la rayita cambia cuánto espacio ocupa el libro
(() => {
  let y0 = null, h0 = 0;
  const asa = $("libro-asa");
  asa.addEventListener("pointerdown", (e) => { y0 = e.clientY; h0 = $("libro-marco").offsetHeight; asa.setPointerCapture(e.pointerId); $("libro-marco").classList.add("arrastrando"); });
  asa.addEventListener("pointermove", (e) => {
    if (y0 == null) return;
    altoLibro = Math.round(Math.max(140, Math.min(innerHeight * 0.75, h0 + e.clientY - y0)));
    $("libro-marco").style.height = altoLibro + "px";
    ajustarSticky();
  });
  const soltar = () => { if (y0 == null) return; y0 = null; $("libro-marco").classList.remove("arrastrando"); try { localStorage.setItem("miDiario.apuntes.altoLibro", String(altoLibro)); } catch (e) {} };
  asa.addEventListener("pointerup", soltar);
  asa.addEventListener("pointercancel", soltar);
})();
function insertarChip(txt) {
  const ed = $("ed-texto");
  const sel = getSelection();
  let r = sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0) : null;
  if (!r) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); }
  r.deleteContents();
  const chip = document.createElement("span");
  chip.className = "min";
  chip.contentEditable = "false";
  chip.textContent = txt;
  const espacio = document.createTextNode("\u00a0");
  r.insertNode(espacio);
  r.insertNode(chip);
  const despues = document.createRange();
  despues.setStart(espacio, 1);
  despues.collapse(true);
  sel.removeAllRanges();
  sel.addRange(despues);
  ed.focus();
}
function insertarMarcaLibro() {
  const api = apiLector();
  const txt = api && api.marca();
  if (!txt) { aviso(marcoLibro() ? "El libro todavía está cargando" : "Primero descarga el libro"); return; }
  insertarChip(txt);
}
function irAMarcaLibro(txt) {
  const api = apiLector();
  if (!api) { aviso(marcoLibro() ? "El libro todavía está cargando" : "Primero descarga el libro"); return; }
  if ($("libro-cuerpo").hidden) $("libro-plegar").click();
  api.ir(txt);
}

// ---------- Citas bíblicas colapsables ----------
let citaRango = null, citaTexto = "", bibliaRV = null, citaListaTexto = "";
async function textoBiblia(refs) {
  if (!bibliaRV) { try { bibliaRV = await dbLeer("rv1909-v1"); } catch (e) {} }
  if (!bibliaRV) return null;
  const partes = [];
  let varios = refs.length > 1 || refs.some(r => r.v1 == null || r.v2 !== r.v1 || r.c2 !== r.c1);
  refs.forEach(r => {
    const libro = bibliaRV[r.b];
    if (!libro) return;
    const c2 = r.c2 || r.c1;
    for (let c = r.c1; c <= c2; c++) {
      const vs = libro[c];
      if (!vs) continue;
      const desde = c === r.c1 && r.v1 ? r.v1 : 1;
      const hasta = c === c2 && r.v2 ? r.v2 : vs.length - 1;
      for (let v = desde; v <= hasta; v++) if (vs[v]) partes.push((varios ? v + " " : "") + vs[v]);
    }
  });
  return partes.join(" ");
}
let modoCita = "b", citaAutorEditada = null;
function ponerModoCita(m) {
  modoCita = m;
  document.querySelectorAll("#hci-modo button").forEach(x => x.classList.toggle("activo", x.dataset.m === m));
  $("hci-bib").hidden = m !== "b";
  $("hci-aut").hidden = m !== "a";
  $("hci-insertar").textContent = citaAutorEditada ? "Guardar" : "Insertar";
}
document.querySelectorAll("#hci-modo button").forEach(x => x.addEventListener("click", () => {
  ponerModoCita(x.dataset.m);
  setTimeout(() => (x.dataset.m === "a" ? (citaTexto && !$("hci-nombre").value ? $("hci-nombre") : $("hci-texto")) : $("hci-ref")).focus(), 60);
}));
function abrirHojaCita(editarAutor) {
  const ed = $("ed-texto"), sel = getSelection();
  citaAutorEditada = editarAutor || null;
  citaRango = !editarAutor && sel.rangeCount && ed.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  citaTexto = citaRango ? citaRango.toString().trim() : "";
  $("hci-ref").value = "";
  $("hci-ayuda").textContent = citaTexto
    ? "El texto que seleccionaste quedará escondido en la cita. Escribe su referencia y la versión."
    : "Escribe la referencia y se traerá el texto de la Reina-Valera 1909. Para usar otra versión, pega el versículo, selecciónalo y toca este botón.";
  $("hci-ver").value = citaTexto ? (localStorage.getItem("miDiario.apuntes.version") || "NTV") : "RV 1909";
  $("hci-ver").disabled = !citaTexto;
  $("hci-estado").textContent = "";
  $("hci-previa").hidden = true;
  citaListaTexto = "";
  let d = {};
  if (editarAutor) { try { d = JSON.parse(editarAutor.dataset.d || "{}"); } catch (e) {} }
  $("hci-nombre").value = editarAutor ? editarAutor.querySelector(".ref").textContent : "";
  $("hci-texto").value = editarAutor ? d.x || "" : citaTexto;
  $("hci-modo").hidden = !!editarAutor;
  ponerModoCita(editarAutor ? "a" : modoCita);
  $("velo").hidden = false; $("hoja-cita").hidden = false;
  setTimeout(() => (modoCita === "a" ? $("hci-nombre") : $("hci-ref")).focus(), 60);
}
let tRef;
$("hci-ref").addEventListener("input", () => { clearTimeout(tRef); tRef = setTimeout(revisarRef, 250); });
async function revisarRef() {
  const txt = $("hci-ref").value.trim();
  citaListaTexto = "";
  $("hci-previa").hidden = true;
  if (!txt) { $("hci-estado").textContent = ""; return; }
  const p = Refs.parse(txt);
  if (!p.refs.length || p.errores.length) { $("hci-estado").textContent = "No entiendo esa cita. Escríbela así: Mt 11:28 o Juan 3:16-18"; return; }
  $("hci-estado").textContent = "✓ " + p.refs.map(Refs.formato).join("; ");
  if (citaTexto) return;
  const t = await textoBiblia(p.refs);
  if (t == null) { $("hci-estado").textContent += " · Abre la Biblia una vez para descargar el texto"; return; }
  citaListaTexto = t;
  $("hci-previa").textContent = t || "No encontré esos versículos.";
  $("hci-previa").hidden = false;
}
$("hci-cancelar").addEventListener("click", cerrarHojas);
// Si después de una cita escribes una coma o un punto, se quita el espacio que puse
let espAuto = null;
$("ed-texto").addEventListener("input", () => {
  const n = espAuto;
  espAuto = null;
  if (!n || !n.isConnected || !/^\u00a0[,.;:!?)\]»”]/.test(n.nodeValue)) return;
  n.nodeValue = n.nodeValue.slice(1);
  const s = getSelection(), r = document.createRange();
  r.setStart(n, n.nodeValue.length); r.collapse(true);
  s.removeAllRanges(); s.addRange(r);
});
function marcarCambio() { editorSucio = true; clearTimeout(tGuardar); tGuardar = setTimeout(guardarEditor, 500); }
// Pone una cita (span) donde estaba el cursor o en lugar del texto seleccionado, y deja el cursor después
function insertarEnTexto(html) {
  const ed = $("ed-texto");
  ed.focus();
  let r = citaRango;
  if (!r || !ed.contains(r.startContainer)) {
    r = document.createRange();
    let ult = ed.lastElementChild;
    if (ult && BLOQUE.has(ult.tagName) && ult.tagName !== "UL" && ult.tagName !== "OL") { r.selectNodeContents(ult); }
    else { const div = document.createElement("div"); ed.appendChild(div); r.selectNodeContents(div); }
    r.collapse(false);
  }
  if (citaTexto) r.deleteContents();
  const tmp = document.createElement("span");
  tmp.innerHTML = html;
  const nodo = tmp.firstChild;
  r.insertNode(nodo);
  // un espacio después para seguir escribiendo en la misma línea
  const sig = nodo.nextSibling;
  let esp = sig && sig.nodeType === 3 && /^[\s\u00a0]/.test(sig.nodeValue) ? sig : null;
  if (!esp) { esp = document.createTextNode("\u00a0"); nodo.after(esp); espAuto = esp; }
  const prev = nodo.previousSibling;
  if (prev && prev.nodeType === 3 && prev.nodeValue && !/[\s\u00a0]$/.test(prev.nodeValue)) prev.nodeValue += " ";
  const s = getSelection(), dr = document.createRange();
  dr.setStart(esp, 1); dr.collapse(true);
  s.removeAllRanges(); s.addRange(dr);
  return nodo;
}
$("hci-insertar").addEventListener("click", async () => {
  if (modoCita === "a") {
    const nombre = $("hci-nombre").value.trim(), texto = $("hci-texto").value.trim();
    if (!nombre) { aviso("Escribe el nombre"); $("hci-nombre").focus(); return; }
    if (!texto) { aviso("Escribe la cita"); $("hci-texto").focus(); return; }
    cerrarHojas();
    tomarFoto();
    if (citaAutorEditada) {
      let d = {}; try { d = JSON.parse(citaAutorEditada.dataset.d || "{}"); } catch (e) {}
      d.x = texto;
      citaAutorEditada.dataset.d = JSON.stringify(datosAutor(d));
      citaAutorEditada.querySelector(".ref").textContent = nombre;
      cerrarPanelAutor(citaAutorEditada); abrirPanelAutor(citaAutorEditada);
      citaAutorEditada = null;
    } else {
      insertarEnTexto(htmlCitaAutor(nombre, { x: texto }));
    }
    marcarCambio(); tomarFoto();
    return;
  }
  await revisarRef();
  const p = Refs.parse($("hci-ref").value.trim());
  if (!p.refs.length || p.errores.length) { $("hci-ref").focus(); return; }
  const texto = citaTexto || citaListaTexto;
  if (!texto) { aviso("No tengo el texto de esa cita todavía"); return; }
  const ref = p.refs.map(Refs.formato).join("; ");
  const ver = citaTexto ? $("hci-ver").value.trim().toUpperCase() : "RV 1909";
  if (citaTexto && ver) try { localStorage.setItem("miDiario.apuntes.version", ver); } catch (e) {}
  cerrarHojas();
  tomarFoto();
  insertarEnTexto(htmlCitaIn(ref, datosCita({ v: ver, x: texto })));
  marcarCambio(); tomarFoto();
});

// Citas de autor: al tocar el nombre, la cita se abre debajo del párrafo (solo para leer)
const bloqueDe = (n) => { const ed = $("ed-texto"); while (n && n.parentNode !== ed) n = n.parentNode; return n; };
function panelDe(ca) { return ca.dataset.k ? $("ed-texto").querySelector(`.ca-abierta[data-k="${ca.dataset.k}"]`) : null; }
function cerrarPanelAutor(ca) { const p = panelDe(ca); if (p) p.remove(); ca.classList.remove("abierta"); }
function abrirPanelAutor(ca) {
  let d = {}; try { d = JSON.parse(ca.dataset.d || "{}"); } catch (e) {}
  if (!ca.dataset.k) ca.dataset.k = Math.random().toString(36).slice(2, 8);
  const nombre = ca.querySelector(".ref").textContent;
  const pan = document.createElement("div");
  pan.className = "ca-abierta";
  pan.contentEditable = "false";
  pan.dataset.k = ca.dataset.k;
  pan.style.setProperty("--cl", COLORES_SUBRAYADO[Number(d.c) || 0]);
  const libro = d.id ? `<span class="cl-libro" role="link">${esc(d.l || "Libro")}</span>${d.lu ? " · " + esc(d.lu) : ""}` : "";
  pan.innerHTML = `<div class="cl-txt">“${esc(d.x || "")}”</div><div class="cl-src"><span>— ${d.id && nombre === d.l ? libro : esc(nombre) + (libro ? ", " + libro : "")}</span>` +
    `<span class="acc"><span class="editar" role="button" aria-label="Editar la cita">✎</span><span class="quitar" role="button" aria-label="Quitar la cita">×</span></span></div>`;
  let ref = bloqueDe(ca);
  if (!ref) return;
  // la primera línea del apunte a veces no tiene su propio bloque: se busca dónde termina
  const finDeLinea = (n) => n.nodeType === 1 && (BLOQUE.has(n.tagName) || n.tagName === "BR");
  if (!(ref.nodeType === 1 && BLOQUE.has(ref.tagName))) {
    while (ref.nextSibling && !finDeLinea(ref.nextSibling)) ref = ref.nextSibling;
    if (ref.nextSibling && ref.nextSibling.tagName === "BR") ref = ref.nextSibling;
  }
  while (ref.nextSibling && ref.nextSibling.classList && ref.nextSibling.classList.contains("ca-abierta")) ref = ref.nextSibling;
  ref.after(pan);
  ca.classList.add("abierta");
}
function quitarCita(nodo, panel) {
  tomarFoto();
  if (panel) panel.remove();
  nodo.remove();
  marcarCambio(); tomarFoto();
  aviso("Cita quitada · puedes deshacer con ↶");
}
$("ed-texto").addEventListener("click", (e) => {
  const ci = e.target.closest(".ci");
  if (ci) {
    e.preventDefault();
    if (e.target.closest(".quitar")) quitarCita(ci);
    else ci.classList.toggle("abierta");
    return;
  }
  const ca = e.target.closest(".ca");
  if (ca) { e.preventDefault(); if (ca.classList.contains("abierta")) cerrarPanelAutor(ca); else abrirPanelAutor(ca); return; }
  const pan = e.target.closest(".ca-abierta");
  if (pan) {
    e.preventDefault();
    const dueño = $("ed-texto").querySelector(`.ca[data-k="${pan.dataset.k}"]`);
    if (!dueño) { pan.remove(); return; }
    if (e.target.closest(".quitar")) { quitarCita(dueño, pan); return; }
    if (e.target.closest(".editar")) { abrirHojaCita(dueño); return; }
    if (e.target.closest(".cl-libro")) {
      let d = {}; try { d = JSON.parse(dueño.dataset.d || "{}"); } catch (x) {}
      let desc = {};
      try { desc = JSON.parse(localStorage.getItem("miDiario.libros.descargados")) || {}; } catch (x) {}
      if (desc[d.id]) guardarEditor().finally(() => { location.href = "lector.html?id=" + encodeURIComponent(d.id) + (d.p ? "&ir=" + encodeURIComponent(d.p) : ""); });
      else aviso("Ese libro no está descargado en este celular. Ábrelo una vez desde Libros.");
      return;
    }
    cerrarPanelAutor(dueño);
  }
});

// ---------- Deshacer y rehacer ----------
// Se guardan "fotos" del texto (con la posición del cursor) mientras escribes y antes de cada formato.
let historial = [], posHist = -1, tFoto = null;
function posCursor() {
  const ed = $("ed-texto"), sel = getSelection();
  if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return null;
  const r = document.createRange();
  r.selectNodeContents(ed);
  r.setEnd(sel.anchorNode, sel.anchorOffset);
  return r.toString().length;
}
function ponerCursor(pos) {
  const ed = $("ed-texto");
  if (pos == null) return;
  const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
  let n, resto = pos;
  while ((n = w.nextNode())) {
    if (resto <= n.nodeValue.length) {
      const r = document.createRange(); r.setStart(n, resto); r.collapse(true);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      return;
    }
    resto -= n.nodeValue.length;
  }
}
function reiniciarHistorial() {
  historial = [{ html: $("ed-texto").innerHTML, pos: null }];
  posHist = 0;
  clearTimeout(tFoto);
  botonesHistorial();
}
function tomarFoto() {
  clearTimeout(tFoto);
  const html = $("ed-texto").innerHTML;
  if (historial[posHist] && historial[posHist].html === html) return;
  historial = historial.slice(0, posHist + 1);
  historial.push({ html, pos: posCursor() });
  if (historial.length > 150) historial.shift();
  posHist = historial.length - 1;
  botonesHistorial();
}
function moverHistorial(paso) {
  tomarFoto();   // guarda lo último que escribiste antes de deshacer
  const nuevo = posHist + paso;
  if (nuevo < 0 || nuevo >= historial.length) return;
  posHist = nuevo;
  const f = historial[posHist];
  $("ed-texto").innerHTML = f.html;
  $("ed-texto").focus();
  // al deshacer, el cursor vuelve a donde estaba el cambio deshecho
  const ref = paso < 0 ? historial[posHist + 1] : f;
  if (ref && ref.pos != null) ponerCursor(Math.min(ref.pos, $("ed-texto").textContent.length));
  editorSucio = true;
  estado("pendiente");
  clearTimeout(tGuardar);
  tGuardar = setTimeout(guardarEditor, 700);
  botonesHistorial();
}
function botonesHistorial() {
  document.querySelector('[data-cmd="deshacer"]').disabled = posHist <= 0;
  document.querySelector('[data-cmd="rehacer"]').disabled = posHist >= historial.length - 1;
}

// ---------- Barra de formato ----------
function comando(cmd) {
  if (cmd === "deshacer") return moverHistorial(-1);
  if (cmd === "rehacer") return moverHistorial(1);
  $("ed-texto").focus();
  tomarFoto();
  if (cmd === "cita") { abrirHojaCita(); return; }
  if (cmd === "marca") { insertarMarcaLibro(); editorSucio = true; clearTimeout(tGuardar); tGuardar = setTimeout(guardarEditor, 700); tomarFoto(); return; }
  if (cmd === "minuto") { insertarMinuto(); editorSucio = true; clearTimeout(tGuardar); tGuardar = setTimeout(guardarEditor, 700); tomarFoto(); return; }
  if (cmd === "formato") { abrirMenuFormato(); return; }
  if (cmd === "alinear") { abrirMenuAlinear(); return; }
  if (cmd === "titulo") {
    // T va rotando: texto → título → subtítulo → texto
    const bloque = (document.queryCommandValue("formatBlock") || "").toLowerCase();
    document.execCommand("formatBlock", false, bloque === "h2" ? "h3" : bloque === "h3" ? "div" : "h2");
  } else {
    document.execCommand(cmd, false, null);
  }
  editorSucio = true;
  clearTimeout(tGuardar);
  tGuardar = setTimeout(guardarEditor, 700);
  tomarFoto();
  marcarBotones();
  if (cmd === "titulo") pintarIndice();
}
document.querySelectorAll(".barra-formato button").forEach(b => {
  // mousedown evita que se pierda la selección al tocar el botón
  b.addEventListener("mousedown", e => e.preventDefault());
  b.addEventListener("click", () => comando(b.dataset.cmd));
});
function marcarBotones() {
  if (!abierto) return;
  const dentro = document.activeElement === $("ed-texto");
  document.querySelectorAll(".barra-formato button").forEach(b => {
    const c = b.dataset.cmd;
    let on = false;
    try {
      if (!dentro) on = false;
      else if (c === "formato") { pintarBotonFormato(); on = false; }
      else if (c === "alinear") { pintarBotonAlinear(b); on = false; }
      else if (c === "titulo") {
        const fb = (document.queryCommandValue("formatBlock") || "").toLowerCase();
        on = fb === "h2" || fb === "h3";
        b.classList.toggle("sub", fb === "h3");
      }
      else on = document.queryCommandState(c);
    } catch (e) {}
    b.classList.toggle("activo", on);
  });
}
document.addEventListener("selectionchange", marcarBotones);

// Tocar el nombre del libro de una cita abre el libro en ese lugar
$("ed-texto").addEventListener("click", (e) => {
  const l = e.target.closest(".cl-libro");
  if (!l) return;
  const c = l.closest(".cita-libro");
  if (!c) return;
  let desc = {};
  try { desc = JSON.parse(localStorage.getItem("miDiario.libros.descargados")) || {}; } catch (x) {}
  const ir = () => { location.href = "lector.html?id=" + encodeURIComponent(c.dataset.id) + (c.dataset.p ? "&ir=" + encodeURIComponent(c.dataset.p) : ""); };
  if (desc[c.dataset.id]) { guardarEditor().finally(ir); }
  else aviso("Ese libro no está descargado en este celular. Ábrelo una vez desde Libros.");
});

// ---------- Menú «A»: color y tamaño del texto ----------
let rangoFormato = null;
const modoOscuro = () => document.documentElement.dataset.modo === "oscuro";
function colorActual() {
  try { return letraColor(document.queryCommandValue("foreColor"), aRGB(getComputedStyle($("ed-texto")).color)); } catch (e) { return ""; }
}
function pintarBotonFormato() {
  const b = document.querySelector('[data-cmd="formato"]');
  const c = COLORES_TEXTO.find(x => x.k === colorActual());
  b.style.setProperty("--subrayado", c ? (modoOscuro() ? c.oscuro : c.claro) : "var(--fucsia)");
}
function tamanoActual() {
  const s = getSelection();
  if (!s.rangeCount) return "";
  let n = s.anchorNode;
  if (n && n.nodeType === 3) n = n.parentElement;
  if (!n || !$("ed-texto").contains(n)) return "";
  const z = parseFloat(getComputedStyle(n).fontSize) / (parseFloat(getComputedStyle($("ed-texto")).fontSize) || 16);
  return z < 0.93 ? "s" : z > 1.12 ? "g" : "n";
}
function abrirMenuFormato() {
  const s = getSelection();
  rangoFormato = s.rangeCount && $("ed-texto").contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  const m = $("menu-formato");
  const actual = colorActual(), tam = tamanoActual();
  m.querySelectorAll("[data-color]").forEach(b => b.classList.toggle("activo", b.dataset.color === actual));
  m.querySelectorAll("[data-tam]").forEach(b => b.classList.toggle("activo", b.dataset.tam === tam));
  const barra = document.querySelector(".barra-formato").getBoundingClientRect();
  m.style.top = Math.round(barra.bottom + 6) + "px";
  m.hidden = false;
}
function cerrarMenuFormato() { $("menu-formato").hidden = true; $("menu-alinear").hidden = true; }
// ---------- Alineación ----------
function alActual() {
  const s = getSelection();
  let n = s.rangeCount ? s.anchorNode : null;
  const ed = $("ed-texto");
  if (n && n.nodeType === 3) n = n.parentElement;
  while (n && n !== ed && !(n.nodeType === 1 && BLOQUE.has(n.tagName) && n.tagName !== "UL" && n.tagName !== "OL")) n = n.parentElement;
  return n && n !== ed ? alDe(n) : "";
}
function pintarBotonAlinear(b) {
  const al = alActual();
  if (b.dataset.al === al) return;
  b.dataset.al = al;
  b.innerHTML = $("menu-alinear").querySelector(`[data-al="${al}"] svg`).outerHTML;
}
function abrirMenuAlinear() {
  const s = getSelection();
  rangoFormato = s.rangeCount && $("ed-texto").contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  const m = $("menu-alinear"), al = alActual();
  m.querySelectorAll("button").forEach(b => b.classList.toggle("activo", b.dataset.al === al));
  $("menu-formato").hidden = true;
  m.style.top = Math.round(document.querySelector(".barra-formato").getBoundingClientRect().bottom + 6) + "px";
  m.hidden = false;
}
function aplicarAlineacion(al) {
  recuperarSeleccion();
  tomarFoto();
  document.execCommand("styleWithCSS", false, true);
  document.execCommand({ c: "justifyCenter", r: "justifyRight", j: "justifyFull" }[al] || "justifyLeft");
  // «izquierda» es lo normal: no se guarda como estilo
  if (!al) $("ed-texto").querySelectorAll('[style*="text-align"]').forEach(x => { if (alDe(x) === "" ) x.style.textAlign = ""; });
  despuesDeFormato();
}
$("menu-alinear").querySelectorAll("button").forEach(b => {
  b.addEventListener("mousedown", e => e.preventDefault());
  b.addEventListener("click", () => { aplicarAlineacion(b.dataset.al); cerrarMenuFormato(); });
});
function recuperarSeleccion() {
  const ed = $("ed-texto");
  ed.focus();
  if (rangoFormato) { const s = getSelection(); s.removeAllRanges(); s.addRange(rangoFormato); }
}
function despuesDeFormato() {
  editorSucio = true;
  clearTimeout(tGuardar);
  tGuardar = setTimeout(guardarEditor, 700);
  tomarFoto();
  marcarBotones();
}
function aplicarColor(k) {
  recuperarSeleccion();
  tomarFoto();
  const c = COLORES_TEXTO.find(x => x.k === k);
  const valor = c ? (modoOscuro() ? c.oscuro : c.claro) : getComputedStyle($("ed-texto")).color;
  document.execCommand("styleWithCSS", false, true);
  document.execCommand("foreColor", false, valor);
  despuesDeFormato();
}
function aplicarTamano(t) {
  recuperarSeleccion();
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) { aviso("Selecciona primero el texto"); return; }
  tomarFoto();
  const ed = $("ed-texto");
  document.execCommand("styleWithCSS", false, false);
  document.execCommand("fontSize", false, "7");
  const nuevos = [];
  ed.querySelectorAll('font[size="7"]').forEach(f => {
    const sp = document.createElement("span");
    sp.className = "tz-" + t;
    while (f.firstChild) sp.appendChild(f.firstChild);
    // lo de adentro deja de tener su propio tamaño
    sp.querySelectorAll("*").forEach(x => {
      if (x.style && x.style.fontSize) x.style.fontSize = "";
      x.classList && x.classList.remove("tz-s", "tz-g", "tz-n");
      if (x.tagName === "FONT") x.removeAttribute("size");
    });
    f.replaceWith(sp);
    nuevos.push(sp);
  });
  // en Chrome, «tamaño 7» también puede quedar como estilo en línea
  ed.querySelectorAll('span[style*="xxx-large"]').forEach(x => { x.style.fontSize = ""; x.classList.add("tz-" + t); nuevos.push(x); });
  if (nuevos.length) {
    const r = document.createRange();
    r.setStartBefore(nuevos[0]); r.setEndAfter(nuevos[nuevos.length - 1]);
    s.removeAllRanges(); s.addRange(r);
  }
  despuesDeFormato();
}
$("menu-formato").querySelectorAll("button").forEach(b => {
  b.addEventListener("mousedown", e => e.preventDefault());
  b.addEventListener("click", () => {
    if (b.dataset.color != null) aplicarColor(b.dataset.color);
    else if (b.dataset.tam) aplicarTamano(b.dataset.tam);
    cerrarMenuFormato();
  });
});
document.addEventListener("pointerdown", (e) => {
  if ($("menu-formato").hidden && $("menu-alinear").hidden) return;
  if (!e.target.closest("#menu-formato, #menu-alinear") && !e.target.closest('[data-cmd="formato"], [data-cmd="alinear"]')) cerrarMenuFormato();
});
window.addEventListener("scroll", cerrarMenuFormato, { passive: true });
$("ed-texto").addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); moverHistorial(-1); }
  else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); moverHistorial(1); }
});

// ---------- Opciones del apunte ----------
function actualizarHojaApunte() {
  const a = indice[abierto];
  if (!a) return;
  const sel = $("ha-carpeta");
  sel.innerHTML = "";
  const opt = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };
  opt("", "Sin carpeta");
  hijosDe("").forEach(([id, c]) => {
    opt(id, (c.tipo === "serie" ? "▸ " : "") + c.n);
    if (c.tipo === "carpeta") hijosDe(id).forEach(([id2, s]) => opt(id2, "    ▸ " + s.n));
  });
  sel.value = a.ca || "";
  if (document.activeElement !== $("ha-video")) $("ha-video").value = esLibro(a.v) ? "" : (a.v || "");
  const sl = $("ha-libro");
  sl.innerHTML = "";
  const opL = (v, t) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sl.appendChild(o); };
  opL("", "Ninguno");
  Libros.datos.libros.slice().sort((x, y) => x.n.localeCompare(y.n, "es")).forEach(l => opL(l.id, l.n));
  const actualL = idDeLibro(a.v);
  if (actualL && !Libros.datos.libros.find(l => l.id === actualL)) opL(actualL, "(libro que ya no está)");
  sl.value = actualL;
  if (!Libros.datos.libros.length && Nube.activa()) Libros.sincronizar().then(() => { if (!$("hoja-apunte").hidden) actualizarHojaApunte(); }).catch(() => {});
  const doc = $("ha-doc");
  doc.hidden = !a.doc;
  if (a.doc) doc.href = `https://docs.google.com/document/d/${a.doc}/edit` + (a.tab ? `?tab=${encodeURIComponent(a.tab)}` : "");
}
$("btn-mas").addEventListener("click", () => { actualizarHojaApunte(); $("velo").hidden = false; $("hoja-apunte").hidden = false; });
$("ha-cerrar").addEventListener("click", cerrarHojas);
$("ha-video").addEventListener("change", () => {
  const a = indice[abierto];
  if (!a) return;
  const v = $("ha-video").value.trim();
  if (v && !/^https?:\/\//i.test(v)) { aviso("Pega el link completo, que empiece con https://"); return; }
  a.v = v;
  a.t = ahoraT(a);
  guardarTodo();
  programarSync(800);
  $("ha-libro").value = "";
  pintarVideo(a);
  if (v) aviso({ youtube: "Video agregado", facebook: "Video de Facebook agregado", drive: "Video de Drive agregado (el minuto se escribe a mano)" }[tipoVideo(v)]
    || "Link guardado (este sitio no se puede reproducir aquí)");
});
$("ha-libro").addEventListener("change", () => {
  const a = indice[abierto];
  if (!a) return;
  const id = $("ha-libro").value;
  a.v = id ? "libro:" + id : "";
  a.t = ahoraT(a);
  guardarTodo();
  programarSync(800);
  $("ha-video").value = "";
  pintarVideo(a);
  if (id) aviso(Libros.estaDescargado(id) ? "Libro agregado arriba del apunte" : "Libro agregado (descárgalo para verlo aquí)");
});
$("ha-carpeta").addEventListener("change", () => {
  const a = indice[abierto];
  if (!a) return;
  a.ca = $("ha-carpeta").value;
  const c = carpetas[a.ca];
  if (c && c.tipo === "serie") a.o = apuntesDe(a.ca, true).reduce((m, [id, x]) => id === abierto ? m : Math.max(m, x.o || 0), 0) + 1;
  a.t = ahoraT(a);
  guardarTodo();
  programarSync(800);
  aviso("Apunte movido");
  abrirEditor(abierto);
});
$("ha-borrar").addEventListener("click", () => {
  const a = indice[abierto];
  if (!a || !confirm("¿Eliminar este apunte? Su Doc queda en la papelera de Drive por 30 días.")) return;
  const vuelta = a.ca;
  indice[abierto] = { borrado: true, t: ahoraT(a) };
  delete pendientes[abierto];
  abierto = null;
  guardarTodo(); cerrarHojas(); programarSync(500);
  ir(vuelta ? { c: vuelta } : null);
});

// Antes de ir a la Biblia se guarda lo que estabas escribiendo
$("btn-biblia").addEventListener("click", async (e) => {
  if (!abierto || !editorSucio) return;
  e.preventDefault();
  await guardarEditor();
  location.href = "biblia.html";
});

// ---------- Inicio ----------
// La primera vez, la carpeta «Prédicas» queda como acceso directo en el menú lateral
if (!localStorage.getItem("miDiario.apuntes.menuIniciado")) {
  const pred = Object.entries(carpetas).find(([, c]) => vivo(c) && normal(c.n) === "predicas");
  if (pred && !Object.values(carpetas).some(c => c && c.menu)) { pred[1].menu = true; pred[1].t = ahoraT(pred[1]); guardarTodo(); programarSync(1000); }
  if (pred || Object.values(carpetas).some(c => c && c.menu)) { try { localStorage.setItem("miDiario.apuntes.menuIniciado", "1"); } catch (e) {} }
}
render();
if (Nube.activa()) sincronizar();
