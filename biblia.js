// ===== Mi Diario — Lector de la Biblia (Reina-Valera 1909) =====

// Texto de dominio público, del repositorio open-bibles (formato USFX).
const FUENTES = [
  "https://cdn.jsdelivr.net/gh/seven1m/open-bibles@master/spa-rv1909.usfx.xml",
  "https://raw.githubusercontent.com/seven1m/open-bibles/master/spa-rv1909.usfx.xml"
];
const VERSION_DATOS = "rv1909-v1";
const MIN_PALABRAS = 3;           // mínimo de palabras para buscar
const MAX_RESULTADOS = 150;       // cuántos resultados se muestran
const CLAVE_AJUSTES = "miDiario.lector.ajustes";
const CLAVE_POSICION = "miDiario.lector.posicion";

const LIBROS = [
  ["GEN","Génesis"],["EXO","Éxodo"],["LEV","Levítico"],["NUM","Números"],["DEU","Deuteronomio"],
  ["JOS","Josué"],["JDG","Jueces"],["RUT","Rut"],["1SA","1 Samuel"],["2SA","2 Samuel"],
  ["1KI","1 Reyes"],["2KI","2 Reyes"],["1CH","1 Crónicas"],["2CH","2 Crónicas"],["EZR","Esdras"],
  ["NEH","Nehemías"],["EST","Ester"],["JOB","Job"],["PSA","Salmos"],["PRO","Proverbios"],
  ["ECC","Eclesiastés"],["SNG","Cantares"],["ISA","Isaías"],["JER","Jeremías"],["LAM","Lamentaciones"],
  ["EZK","Ezequiel"],["DAN","Daniel"],["HOS","Oseas"],["JOL","Joel"],["AMO","Amós"],
  ["OBA","Abdías"],["JON","Jonás"],["MIC","Miqueas"],["NAM","Nahúm"],["HAB","Habacuc"],
  ["ZEP","Sofonías"],["HAG","Hageo"],["ZEC","Zacarías"],["MAL","Malaquías"],
  ["MAT","Mateo"],["MRK","Marcos"],["LUK","Lucas"],["JHN","Juan"],["ACT","Hechos"],
  ["ROM","Romanos"],["1CO","1 Corintios"],["2CO","2 Corintios"],["GAL","Gálatas"],["EPH","Efesios"],
  ["PHP","Filipenses"],["COL","Colosenses"],["1TH","1 Tesalonicenses"],["2TH","2 Tesalonicenses"],
  ["1TI","1 Timoteo"],["2TI","2 Timoteo"],["TIT","Tito"],["PHM","Filemón"],["HEB","Hebreos"],
  ["JAS","Santiago"],["1PE","1 Pedro"],["2PE","2 Pedro"],["1JN","1 Juan"],["2JN","2 Juan"],
  ["3JN","3 Juan"],["JUD","Judas"],["REV","Apocalipsis"]
];
const PRIMER_NT = "MAT";
// Códigos alternativos que algunos archivos usan
const ALIAS = { EZE:"EZK", JOE:"JOL", NAH:"NAM", SOL:"SNG", SON:"SNG", PHI:"PHP", JAM:"JAS", JOH:"JHN", MAR:"MRK", JDE:"JUD", PSM:"PSA" };

const $ = (id) => document.getElementById(id);
const NOMBRE = Object.fromEntries(LIBROS);

let biblia = null;      // { GEN: [ , [ , "v1", "v2" ...], ... ], ... }
let orden = [];         // ids de libros presentes, en orden

// ---------- Sesión: si no hay sesión en este dispositivo, volver al inicio ----------
try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

// ---------- Almacenamiento local (IndexedDB) para no descargar cada vez ----------
function abrirDB() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open("miDiario", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("datos");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function dbLeer(clave) {
  const db = await abrirDB();
  return new Promise((ok, mal) => {
    const r = db.transaction("datos").objectStore("datos").get(clave);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function dbGuardar(clave, valor) {
  const db = await abrirDB();
  return new Promise((ok, mal) => {
    const t = db.transaction("datos", "readwrite");
    t.objectStore("datos").put(valor, clave);
    t.oncomplete = () => ok();
    t.onerror = () => mal(t.error);
  });
}

// ---------- Lectura del archivo USFX ----------
const IGNORAR = new Set(["id","h","toc","f","fe","x","rem","ide","languageCode","s","ms","mt","d","periph","toc1","toc2","toc3"]);

function parsearUSFX(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("No se pudo leer el archivo");
  const libros = {};
  let libro = null, cap = null, vers = null, buf = "";

  function cerrar() {
    if (libro && cap && vers) {
      const t = buf.replace(/\s+/g, " ").trim();
      if (t) (libro[cap] || (libro[cap] = []))[vers] = t;
    }
    vers = null; buf = "";
  }
  function recorrer(nodo) {
    for (let n = nodo.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { if (vers) buf += n.nodeValue; continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (tag === "book") {
        cerrar();
        let id = (n.getAttribute("id") || "").toUpperCase();
        id = ALIAS[id] || id;
        libro = NOMBRE[id] ? (libros[id] = []) : null;
        cap = null;
        if (libro) recorrer(n);
        cerrar(); libro = null;
        continue;
      }
      if (tag === "c") { cerrar(); cap = parseInt(n.getAttribute("id"), 10) || null; continue; }
      if (tag === "v") { cerrar(); vers = parseInt(n.getAttribute("id"), 10) || null; continue; }
      if (tag === "ve") { cerrar(); continue; }
      if (IGNORAR.has(tag)) continue;
      if (tag === "p" && vers) buf += " ";
      recorrer(n);
    }
  }
  recorrer(doc.documentElement);
  return libros;
}

async function descargar() {
  let ultimoError;
  for (const url of FUENTES) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.text();
    } catch (e) { ultimoError = e; }
  }
  throw ultimoError;
}

async function cargarBiblia() {
  $("estado").hidden = false;
  $("btn-reintentar").hidden = true;
  try {
    let datos = null;
    try { datos = await dbLeer(VERSION_DATOS); } catch (e) {}
    if (!datos) {
      $("estado-texto").textContent = "Descargando la Biblia por primera vez (unos 2 MB)…";
      const xml = await descargar();
      $("estado-texto").textContent = "Ordenando libros y capítulos…";
      await new Promise(r => setTimeout(r, 30));
      datos = parsearUSFX(xml);
      if (!Object.keys(datos).length) throw new Error("Archivo vacío");
      try { await dbGuardar(VERSION_DATOS, datos); } catch (e) {}
    }
    biblia = datos;
    orden = LIBROS.map(l => l[0]).filter(id => biblia[id] && biblia[id].length);
    $("estado").hidden = true;
    iniciarLectura();
  } catch (e) {
    $("estado-texto").textContent = "No se pudo cargar la Biblia. Revisa tu conexión a internet.";
    $("btn-reintentar").hidden = false;
    document.querySelector(".spinner").hidden = true;
  }
}
$("btn-reintentar").addEventListener("click", () => {
  document.querySelector(".spinner").hidden = false;
  cargarBiblia();
});

// ---------- Navegación entre capítulos ----------
function numCaps(b) { return biblia[b].length - 1; }
function siguiente(b, c) {
  if (c < numCaps(b)) return [b, c + 1];
  const i = orden.indexOf(b);
  return i < orden.length - 1 ? [orden[i + 1], 1] : null;
}
function anterior(b, c) {
  if (c > 1) return [b, c - 1];
  const i = orden.indexOf(b);
  return i > 0 ? [orden[i - 1], numCaps(orden[i - 1])] : null;
}

// ---------- Pintar capítulos (lectura en cascada) ----------
const lector = $("lector");
let primero = null, ultimo = null;   // primer y último capítulo en pantalla
let centArriba, centAbajo, observador;

function crearCapitulo(b, c) {
  const sec = document.createElement("section");
  sec.className = "capitulo";
  sec.dataset.b = b; sec.dataset.c = c;

  const titulo = document.createElement("div");
  titulo.className = "cap-libro" + (c === 1 ? " nuevo-libro" : "");
  titulo.textContent = NOMBRE[b];
  sec.appendChild(titulo);

  const p = document.createElement("p");
  const num = document.createElement("span");
  num.className = "cap-num";
  num.textContent = c;
  p.appendChild(num);

  const versos = biblia[b][c] || [];
  versos.forEach((t, v) => {
    if (!t) return;
    const s = document.createElement("span");
    s.className = "vs";
    s.id = `v-${b}-${c}-${v}`;
    s.dataset.b = b; s.dataset.c = c; s.dataset.v = v;
    construirVerso(s);
    p.appendChild(s);
  });
  sec.appendChild(p);
  return sec;
}

function irA(b, c, v) {
  if (!biblia[b] || !biblia[b][c]) return;
  if (observador) observador.disconnect();
  lector.innerHTML = "";
  centArriba = document.createElement("div"); centArriba.className = "centinela";
  centAbajo = document.createElement("div"); centAbajo.className = "centinela";
  lector.appendChild(centArriba);
  lector.appendChild(crearCapitulo(b, c));
  lector.appendChild(centAbajo);
  primero = [b, c]; ultimo = [b, c];

  // agrega el siguiente capítulo para que se pueda seguir leyendo de inmediato
  agregarAbajo();

  const destino = v && v > 1 ? document.getElementById(`v-${b}-${c}-${v}`) : null;
  if (destino) {
    destino.scrollIntoView({ block: "start" });
    destino.classList.add("destello");
    setTimeout(() => destino.classList.remove("destello"), 1600);
  } else {
    window.scrollTo(0, 0);
  }
  actualizarReferencia(b, c);

  observador = new IntersectionObserver((entradas) => {
    entradas.forEach(e => {
      if (!e.isIntersecting) return;
      if (e.target === centAbajo) agregarAbajo();
      if (e.target === centArriba) agregarArriba();
    });
  }, { rootMargin: "600px 0px" });
  // espera un momento antes de cargar hacia arriba, para no mover el texto al llegar
  setTimeout(() => { observador.observe(centAbajo); observador.observe(centArriba); }, 400);
}

function agregarAbajo() {
  const s = siguiente(ultimo[0], ultimo[1]);
  if (!s) {
    if (!lector.querySelector(".fin")) {
      const f = document.createElement("div");
      f.className = "fin"; f.textContent = "Fin de la Biblia";
      lector.appendChild(f);
    }
    return;
  }
  lector.insertBefore(crearCapitulo(s[0], s[1]), centAbajo);
  ultimo = s;
}

function agregarArriba() {
  const a = anterior(primero[0], primero[1]);
  if (!a) return;
  const alto = document.documentElement.scrollHeight;
  lector.insertBefore(crearCapitulo(a[0], a[1]), centArriba.nextSibling);
  window.scrollBy(0, document.documentElement.scrollHeight - alto);
  primero = a;
}

// ---------- Referencia actual en la barra superior ----------
let refActual = null;
function actualizarReferencia(b, c) {
  const clave = b + c;
  if (clave === refActual) return;
  refActual = clave;
  $("ref-texto").textContent = `${NOMBRE[b]} ${c}`;
  try { localStorage.setItem(CLAVE_POSICION, JSON.stringify({ b, c })); } catch (e) {}
}
let pendiente = false;
window.addEventListener("scroll", () => {
  if (pendiente || !biblia) return;
  pendiente = true;
  requestAnimationFrame(() => {
    pendiente = false;
    const limite = 90;
    let actual = null;
    for (const sec of lector.querySelectorAll(".capitulo")) {
      if (sec.getBoundingClientRect().top <= limite) actual = sec; else break;
    }
    actual = actual || lector.querySelector(".capitulo");
    if (actual) actualizarReferencia(actual.dataset.b, +actual.dataset.c);
  });
}, { passive: true });

// ---------- Destacados y comentarios (guardados en este dispositivo) ----------
const CLAVE_MARCAS = "miDiario.biblia.marcas";
const CLAVE_CATEGORIAS = "miDiario.biblia.categorias";
const NOMBRES_INICIALES = ["Promesas", "Oración", "Enseñanza", "Me encanta"];
const ICONO_GLOBO = '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5z"/></svg>';

function leerJSON(clave, defecto) {
  try { return JSON.parse(localStorage.getItem(clave)) || defecto; } catch (e) { return defecto; }
}
// { "JHN.1.4": { c: 1, n: "comentario", t: fecha } }   — un borrado queda como { borrado: true, t }
let marcas = leerJSON(CLAVE_MARCAS, {});
let categorias = leerJSON(CLAVE_CATEGORIAS, NOMBRES_INICIALES.slice());
let categoriasT = +(localStorage.getItem(CLAVE_CATEGORIAS + ".t") || 0);
function guardarMarcas(sinSubir) {
  try { localStorage.setItem(CLAVE_MARCAS, JSON.stringify(marcas)); } catch (e) {}
  if (!sinSubir) programarSync();
}
function guardarCategorias(sinSubir) {
  if (!sinSubir) categoriasT = Date.now();
  try {
    localStorage.setItem(CLAVE_CATEGORIAS, JSON.stringify(categorias));
    localStorage.setItem(CLAVE_CATEGORIAS + ".t", String(categoriasT));
  } catch (e) {}
  if (!sinSubir) programarSync();
}
const marcaViva = (m) => m && !m.borrado;
// El cuarto color se llamaba "Preguntas"; ahora es "Me encanta"
if (categorias[3] === "Preguntas") { categorias[3] = "Me encanta"; guardarCategorias(true); categoriasT = Date.now(); try { localStorage.setItem(CLAVE_CATEGORIAS + ".t", String(categoriasT)); } catch (e) {} }
const claveVerso = (b, c, v) => `${b}.${c}.${v}`;

function construirVerso(s) {
  const { b, c, v } = s.dataset;
  const t = biblia[b][c][v];
  const m = marcas[claveVerso(b, c, v)];
  const abierto = s.querySelector(".globo.abierto") !== null;
  s.className = "vs" + (m && m.c != null ? " m" + m.c : "") + (s.classList.contains("elegido") ? " elegido" : "");
  s.textContent = "";
  if (+v !== 1) {   // el versículo 1 va junto al número grande del capítulo
    const sup = document.createElement("sup");
    sup.textContent = v;
    s.appendChild(sup);
  }
  s.appendChild(document.createTextNode(t + " "));
  if (m && m.n) {
    const g = document.createElement("button");
    g.className = "globo" + (abierto ? " abierto" : "");
    g.setAttribute("aria-label", "Ver comentario");
    g.innerHTML = ICONO_GLOBO;
    s.appendChild(g);
    const com = document.createElement("span");
    com.className = "comentario";
    com.textContent = m.n;
    com.hidden = !abierto;
    s.appendChild(com);
  }
}
function refrescarVerso(b, c, v) {
  const s = document.getElementById(`v-${b}-${c}-${v}`);
  if (s) construirVerso(s);
}

// Tocar un versículo abre la hoja; tocar el globito abre/cierra el comentario
lector.addEventListener("click", (e) => {
  const globo = e.target.closest(".globo");
  if (globo) {
    e.stopPropagation();
    const com = globo.nextElementSibling;
    com.hidden = !com.hidden;
    globo.classList.toggle("abierto", !com.hidden);
    return;
  }
  if (e.target.closest(".comentario")) return;
  const s = e.target.closest(".vs");
  if (!s || (window.getSelection && String(window.getSelection()).length)) return;
  tocarVerso(s);
});

// ---------- Selección de uno o varios versículos consecutivos ----------
// sel = { b, c, ancla, desde, hasta }  (siempre dentro de un mismo capítulo)
let sel = null;
function versosSel() {
  const r = [];
  if (!sel) return r;
  for (let v = sel.desde; v <= sel.hasta; v++) if (biblia[sel.b][sel.c][v]) r.push(v);
  return r;
}
function marcarElegidos(activo) {
  versosSel().forEach(v => {
    const el = document.getElementById(`v-${sel.b}-${sel.c}-${v}`);
    if (el) el.classList.toggle("elegido", activo);
  });
}
function tocarVerso(s) {
  const b = s.dataset.b, c = +s.dataset.c, v = +s.dataset.v;
  if (sel && !$("panel-marca").hidden && sel.b === b && sel.c === c) {
    if (sel.desde === sel.hasta && v === sel.ancla) { cerrarPaneles(); return; }   // tocar de nuevo el mismo: cerrar
    guardarNotaPendiente();
    marcarElegidos(false);
    sel.desde = Math.min(sel.ancla, v);
    sel.hasta = Math.max(sel.ancla, v);
  } else {
    if (sel) { guardarNotaPendiente(); marcarElegidos(false); }
    sel = { b, c, ancla: v, desde: v, hasta: v };
  }
  marcarElegidos(true);
  pintarHojaMarca();
  if ($("panel-marca").hidden) {
    $("panel-marca").hidden = false;
    // si el versículo queda tapado por la hoja, sube el texto
    const tope = $("panel-marca").getBoundingClientRect().top;
    const abajo = s.getBoundingClientRect().bottom;
    if (abajo > tope - 12) window.scrollBy({ top: abajo - tope + 40, behavior: "smooth" });
  }
}
function refSel() {
  return `${NOMBRE[sel.b]} ${sel.c}:${sel.desde}` + (sel.hasta > sel.desde ? `-${sel.hasta}` : "");
}
// el comentario de un tramo se guarda en su último versículo
const claveNota = () => claveVerso(sel.b, sel.c, versosSel().slice(-1)[0]);

function pintarHojaMarca() {
  const vs = versosSel();
  $("marca-ref").textContent = refSel();
  $("marca-pista").textContent = vs.length > 1
    ? `${vs.length} versículos seleccionados`
    : "Toca otro versículo para seleccionar varios";
  const colores = vs.map(v => { const m = marcas[claveVerso(sel.b, sel.c, v)]; return m && m.c != null ? m.c : null; });
  pintarColores(colores.every(x => x === colores[0]) ? colores[0] : null);
  const m = marcas[claveNota()] || {};
  $("marca-nota").value = m.n || "";
  $("marca-nota").hidden = !m.n;
  $("marca-cuenta").hidden = !m.n;
  actualizarCuenta();
  $("marca-comentar").textContent = m.n ? "Editar" : "Comentar";
}

function pintarColores(activo) {
  const cont = $("marca-colores");
  cont.innerHTML = "";
  categorias.forEach((nombre, i) => {
    const btn = document.createElement("button");
    btn.className = "color" + (activo === i ? " activo" : "");
    btn.innerHTML = `<i style="background:var(--m${i})"></i><span></span>`;
    btn.querySelector("span").textContent = nombre;
    btn.addEventListener("click", () => cambiarColor(i));
    cont.appendChild(btn);
  });
  const q = document.createElement("button");
  q.className = "color quitar";
  q.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></i><span>Quitar</span>';
  q.addEventListener("click", () => cambiarColor(null));
  cont.appendChild(q);
}

function actualizarMarca(k, cambios) {
  const m = Object.assign({}, marcas[k], cambios, { t: Date.now() });
  if (m.c == null && !m.n) marcas[k] = { borrado: true, t: m.t };   // se recuerda el borrado para los demás dispositivos
  else { delete m.borrado; marcas[k] = m; }
  const [b, c, v] = k.split(".");
  refrescarVerso(b, c, v);
}
function cambiarColor(i) {
  if (!sel) return;
  const vs = versosSel();
  // si todo el tramo ya tiene ese color, tocarlo lo quita
  const todos = i != null && vs.every(v => { const m = marcas[claveVerso(sel.b, sel.c, v)]; return m && m.c === i; });
  const nuevo = todos ? null : i;
  vs.forEach(v => actualizarMarca(claveVerso(sel.b, sel.c, v), { c: nuevo }));
  guardarMarcas();
  pintarColores(nuevo);
}
function actualizarCuenta() { $("marca-cuenta").textContent = `${$("marca-nota").value.length}/280`; }
$("marca-nota").addEventListener("input", actualizarCuenta);
$("marca-comentar").addEventListener("click", () => {
  $("marca-nota").hidden = false;
  $("marca-cuenta").hidden = false;
  $("marca-nota").focus();
});
$("marca-copiar").addEventListener("click", async () => {
  if (!sel) return;
  const vs = versosSel();
  const cuerpo = vs.length > 1
    ? vs.map(v => `${v} ${biblia[sel.b][sel.c][v]}`).join(" ")
    : biblia[sel.b][sel.c][vs[0]];
  const texto = `“${cuerpo}” ${refSel()} (RV 1909)`;
  try { await navigator.clipboard.writeText(texto); mostrarAviso(vs.length > 1 ? "Versículos copiados" : "Versículo copiado"); }
  catch (e) { mostrarAviso("No se pudo copiar"); }
});
function guardarNotaPendiente() {
  if (!sel) return;
  const nota = $("marca-nota").value.trim();
  const k = claveNota();
  if (nota !== ((marcas[k] && marcas[k].n) || "")) {
    actualizarMarca(k, { n: nota || undefined });
    guardarMarcas();
  }
}
function cerrarHojaMarca() {
  if (!sel) return;
  guardarNotaPendiente();
  marcarElegidos(false);
  sel = null;
}
$("marca-listo").addEventListener("click", cerrarPaneles);

let temporizadorAviso;
function mostrarAviso(texto) {
  const t = $("toast");
  t.textContent = texto;
  t.classList.add("show");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => t.classList.remove("show"), 1600);
}

// ---------- Respaldo en Google (si el script está configurado) ----------
let sincronizando = false, repetir = false, tSync = null, avisoMostrado = false;
function programarSync() {
  if (!Nube.activa()) return;
  clearTimeout(tSync);
  tSync = setTimeout(sincronizar, 1500);
}
async function sincronizar() {
  if (!Nube.activa() || !biblia) return;
  if (sincronizando) { repetir = true; return; }
  sincronizando = true;
  try {
    const r = await Nube.llamar("marcas.sincronizar", { marcas, categorias: { nombres: categorias, t: categoriasT } });
    const antes = marcas;
    const nuevo = r.marcas || {};
    // si cambiaste algo mientras se sincronizaba, tu cambio local se mantiene
    Object.keys(antes).forEach(k => { if (!nuevo[k] || (antes[k].t || 0) > (nuevo[k].t || 0)) nuevo[k] = antes[k]; });
    const cambiados = new Set([...Object.keys(antes), ...Object.keys(nuevo)]
      .filter(k => JSON.stringify(antes[k]) !== JSON.stringify(nuevo[k])));
    marcas = nuevo;
    guardarMarcas(true);
    if (r.categorias && (r.categorias.t || 0) > categoriasT) {
      categorias = r.categorias.nombres;
      categoriasT = r.categorias.t;
      guardarCategorias(true);
    }
    cambiados.forEach(k => { const [b, c, v] = k.split("."); refrescarVerso(b, c, v); });
    if (!$("panel-marcas").hidden) { pintarFiltros(); pintarListaMarcas(); }
    avisoMostrado = false;
  } catch (e) {
    if (!avisoMostrado) {
      mostrarAviso(e.sinConexion ? "Sin conexión: se respaldará después" : "No se pudo respaldar: " + e.message);
      avisoMostrado = true;
    }
  } finally {
    sincronizando = false;
    if (repetir) { repetir = false; programarSync(); }
  }
}
window.addEventListener("online", programarSync);
document.addEventListener("visibilitychange", () => { if (!document.hidden) programarSync(); });

// ---------- Mis destacados ----------
let filtro = "todos";
function pintarFiltros() {
  const cont = $("marcas-filtros");
  cont.innerHTML = "";
  const opciones = [["todos", "Todos", null]].concat(categorias.map((n, i) => [i, n, `var(--m${i})`]), [["notas", "Con comentario", null]]);
  opciones.forEach(([valor, texto, color]) => {
    const b = document.createElement("button");
    b.className = "filtro" + (filtro === valor ? " activo" : "");
    b.innerHTML = (color ? `<span class="punto" style="background:${color}"></span>` : "") + "<span></span>";
    b.lastChild.textContent = texto;
    b.addEventListener("click", () => { filtro = valor; pintarFiltros(); pintarListaMarcas(); });
    cont.appendChild(b);
  });
}
let vistaMarcas = "versos";
function cambiarVistaMarcas(v) {
  vistaMarcas = v;
  $("seg-versos").classList.toggle("activo", v === "versos");
  $("seg-estudios").classList.toggle("activo", v === "estudios");
  $("marcas-filtros").hidden = v !== "versos";
  $("btn-editar-nombres").style.visibility = v === "versos" ? "visible" : "hidden";
  if (v !== "versos") $("marcas-nombres").hidden = true;
  pintarListaMarcas();
}
$("seg-versos").addEventListener("click", () => cambiarVistaMarcas("versos"));
$("seg-estudios").addEventListener("click", () => cambiarVistaMarcas("estudios"));

// Frases destacadas de los estudios: agrupadas por estudio, con el día anotado
function pintarFrases() {
  const lista = $("marcas-lista");
  lista.innerHTML = "";
  const frases = Frases.lista();
  if (!frases.length) {
    lista.innerHTML = '<p class="vacio">Todavía no tienes frases destacadas. En un plan de estudio, abre la pestaña Estudio y toca una frase para destacarla.</p>';
    return;
  }
  const porPlan = {};
  frases.forEach(f => (porPlan[f.p] = porPlan[f.p] || { nombre: f.pn, frases: [] }).frases.push(f));
  const orden = (k) => k.split("|").slice(2).map(Number);
  const frag = document.createDocumentFragment();
  Object.values(porPlan).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).forEach(g => {
    const h = document.createElement("p");
    h.className = "estudio-grupo";
    h.innerHTML = '<span class="punto"></span><span></span><small></small>';
    h.children[1].textContent = g.nombre || "Estudio";
    h.children[2].textContent = `${g.frases.length} frase${g.frases.length > 1 ? "s" : ""}`;
    frag.appendChild(h);
    g.frases.sort((a, b) => (a.dn - b.dn) || (orden(a.k)[0] - orden(b.k)[0]) || (orden(a.k)[1] - orden(b.k)[1])).forEach(f => {
      const it = document.createElement("button");
      it.className = "item-marca item-frase";
      it.innerHTML = '<div class="dia-nota"></div><div class="txt"></div>';
      it.querySelector(".dia-nota").textContent = `Día ${f.dn} · ${f.dt}`;
      it.querySelector(".txt").textContent = f.x;
      if (f.n) {
        const com = document.createElement("div");
        com.className = "com";
        com.innerHTML = ICONO_GLOBO + "<span></span>";
        com.lastChild.textContent = f.n;
        it.appendChild(com);
      }
      it.addEventListener("click", () => {
        location.href = "planes.html#" + new URLSearchParams({ p: f.p, d: f.d, t: "est", f: f.k });
      });
      frag.appendChild(it);
    });
  });
  lista.appendChild(frag);
}
Frases.alCambiar(() => { if (!$("panel-marcas").hidden && vistaMarcas === "estudios") pintarFrases(); });

function pintarListaMarcas() {
  if (vistaMarcas === "estudios") return pintarFrases();
  const lista = $("marcas-lista");
  lista.innerHTML = "";
  const pos = (k) => { const [b, c, v] = k.split("."); return orden.indexOf(b) * 1e6 + (+c) * 1e3 + (+v); };
  const claves = Object.keys(marcas)
    .filter(k => marcaViva(marcas[k]))
    .filter(k => { const [b, c, v] = k.split("."); return biblia[b] && biblia[b][c] && biblia[b][c][v]; })
    .filter(k => filtro === "todos" || (filtro === "notas" ? marcas[k].n : marcas[k].c === filtro))
    .sort((a, b) => pos(a) - pos(b));
  if (!claves.length) {
    lista.innerHTML = '<p class="vacio"></p>';
    lista.firstChild.textContent = Object.values(marcas).some(marcaViva)
      ? "No hay versículos en este filtro."
      : "Todavía no tienes destacados. Toca un versículo mientras lees para destacarlo o comentarlo.";
    return;
  }
  // Junta versículos seguidos del mismo color en un solo tramo (ej.: Juan 3:16-18).
  // Un comentario cierra el tramo, porque se guarda en su último versículo.
  const tramos = [];
  claves.forEach(k => {
    const [b, c, v] = k.split(".");
    const m = marcas[k];
    const ult = tramos[tramos.length - 1];
    if (ult && ult.b === b && ult.c === c && +v === ult.hasta + 1 && m.c != null && m.c === ult.color && !ult.nota) {
      ult.hasta = +v;
      if (m.n) ult.nota = m.n;
    } else {
      tramos.push({ b, c, desde: +v, hasta: +v, color: m.c, nota: m.n });
    }
  });

  const frag = document.createDocumentFragment();
  tramos.forEach(({ b, c, desde, hasta, color, nota }) => {
    const it = document.createElement("button");
    it.className = "item-marca";
    it.innerHTML = '<div class="cab"><span class="punto"></span><span class="ref"></span><span class="cat"></span></div><div class="txt"></div>';
    const punto = it.querySelector(".punto");
    if (color != null) punto.style.background = `var(--m${color})`; else punto.remove();
    it.querySelector(".ref").textContent = `${NOMBRE[b]} ${c}:${desde}` + (hasta > desde ? `-${hasta}` : "");
    it.querySelector(".cat").textContent = color != null ? "· " + categorias[color] : "";
    const txt = it.querySelector(".txt");
    for (let v = desde; v <= hasta; v++) {
      if (hasta > desde) { const sup = document.createElement("sup"); sup.textContent = v + " "; txt.appendChild(sup); }
      txt.appendChild(document.createTextNode((biblia[b][c][v] || "") + " "));
    }
    if (nota) {
      const com = document.createElement("div");
      com.className = "com";
      com.innerHTML = ICONO_GLOBO + "<span></span>";
      com.lastChild.textContent = nota;
      it.appendChild(com);
    }
    it.addEventListener("click", () => { cerrarPaneles(); irA(b, +c, desde); });
    frag.appendChild(it);
  });
  lista.appendChild(frag);
}
function pintarEditorNombres() {
  const cont = $("marcas-nombres");
  cont.innerHTML = "";
  categorias.forEach((n, i) => {
    const l = document.createElement("label");
    l.innerHTML = `<span class="punto" style="background:var(--m${i});width:18px;height:18px"></span><input maxlength="20">`;
    const inp = l.querySelector("input");
    inp.value = n;
    inp.setAttribute("aria-label", `Nombre del color ${i + 1}`);
    inp.addEventListener("input", () => {
      categorias[i] = inp.value.trim() || NOMBRES_INICIALES[i];
      guardarCategorias(); pintarFiltros(); pintarListaMarcas();
    });
    cont.appendChild(l);
  });
}
$("btn-editar-nombres").addEventListener("click", () => {
  const ed = $("marcas-nombres");
  ed.hidden = !ed.hidden;
  if (!ed.hidden) pintarEditorNombres();
});
$("btn-marcas").addEventListener("click", () => {
  if (!biblia) return;
  $("marcas-nombres").hidden = true;
  abrirPanel("panel-marcas");
  Frases.sincronizar(mostrarAviso);
  pintarFiltros();
  pintarListaMarcas();
});

// ---------- Paneles ----------
function abrirPanel(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
function cerrarPaneles() {
  cerrarHojaMarca();
  ["panel-selector", "panel-buscar", "panel-ajustes", "panel-marcas", "panel-marca", "velo"].forEach(id => $(id).hidden = true);
  document.body.style.overflow = "";
}
document.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", cerrarPaneles));
$("velo").addEventListener("click", cerrarPaneles);
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarPaneles(); });

// ---------- Selector libro → capítulo → versículo ----------
let selPaso = "libros", selLibro = null, selCap = null;

function botonera(clase, items, alElegir, actual) {
  const div = document.createElement("div");
  div.className = clase;
  items.forEach(([valor, texto]) => {
    const b = document.createElement("button");
    b.textContent = texto;
    if (valor === actual) b.classList.add("actual");
    b.addEventListener("click", () => alElegir(valor));
    div.appendChild(b);
  });
  return div;
}

function pintarSelector() {
  const cuerpo = $("sel-cuerpo");
  cuerpo.innerHTML = "";
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem(CLAVE_POSICION)); } catch (e) {}
  const libroActual = pos ? pos.b : null, capActual = pos ? pos.c : null;
  $("sel-atras").style.visibility = selPaso === "libros" ? "hidden" : "visible";

  if (selPaso === "libros") {
    $("sel-titulo").textContent = "Libros";
    cuerpo.appendChild(accesoPlanes());
    const iNT = orden.indexOf(PRIMER_NT);
    const grupos = [["Antiguo Testamento", orden.slice(0, iNT)], ["Nuevo Testamento", orden.slice(iNT)]];
    grupos.forEach(([nombre, ids]) => {
      if (!ids.length) return;
      const h = document.createElement("p"); h.className = "grupo"; h.textContent = nombre;
      cuerpo.appendChild(h);
      cuerpo.appendChild(botonera("libros", ids.map(id => [id, NOMBRE[id]]), (id) => {
        selLibro = id;
        if (numCaps(id) === 1) { selCap = 1; selPaso = "versiculos"; } else selPaso = "capitulos";
        pintarSelector();
      }, libroActual));
    });
    const marcado = cuerpo.querySelector(".actual");
    if (marcado) marcado.scrollIntoView({ block: "center" });
  } else if (selPaso === "capitulos") {
    $("sel-titulo").textContent = NOMBRE[selLibro];
    const caps = [];
    for (let c = 1; c <= numCaps(selLibro); c++) if (biblia[selLibro][c]) caps.push([c, c]);
    cuerpo.appendChild(botonera("numeros", caps, (c) => { selCap = c; selPaso = "versiculos"; pintarSelector(); },
      selLibro === libroActual ? capActual : null));
  } else {
    $("sel-titulo").textContent = `${NOMBRE[selLibro]} ${selCap}`;
    const vs = [];
    (biblia[selLibro][selCap] || []).forEach((t, v) => { if (t) vs.push([v, v]); });
    cuerpo.appendChild(botonera("numeros", vs, (v) => { cerrarPaneles(); irA(selLibro, selCap, v); }));
  }
  cuerpo.scrollTop = 0;
}
$("sel-atras").addEventListener("click", () => {
  if (selPaso === "versiculos") selPaso = numCaps(selLibro) === 1 ? "libros" : "capitulos";
  else selPaso = "libros";
  pintarSelector();
});
$("btn-ref").addEventListener("click", () => {
  if (!biblia) return;
  selPaso = "libros";
  abrirPanel("panel-selector");
  pintarSelector();
});

// Tarjeta "Planes de estudio" arriba de la lista de libros (con el plan en curso, si hay)
function accesoPlanes() {
  const a = document.createElement("a");
  a.className = "acceso-planes";
  a.href = "planes.html";
  a.innerHTML = `<span class="ic"><svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M9 9l2 2 4-4M9 15h6"/></svg></span>
    <span><b>Planes de estudio</b><small></small></span>
    <svg class="flecha" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>`;
  let sub = "Tus estudios por días";
  try {
    const indice = (JSON.parse(localStorage.getItem("miDiario.planes.indice")) || []).filter(p => p.publicado !== false);
    if (indice.length === 1) { sub = "Continuar · " + indice[0].nombre; a.href = "planes.html#" + new URLSearchParams({ p: indice[0].id }); }
    else if (indice.length > 1) sub = `${indice.length} planes`;
  } catch (e) {}
  a.querySelector("small").textContent = sub;
  return a;
}

// ---------- Buscador (frases de 3 palabras o más) ----------
let indice = null;
function construirIndice() {
  indice = [];
  orden.forEach(b => biblia[b].forEach((vs, c) => {
    if (vs) vs.forEach((t, v) => { if (t) indice.push([b, c, v, t]); });
  }));
}
const VARIANTES = { a:"aáàäâ", e:"eéèëê", i:"iíìïî", o:"oóòöô", u:"uúùüû", n:"nñ", c:"cç" };
function quitarTildes(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
function regexDeFrase(palabras) {
  const partes = palabras.map(p => [...quitarTildes(p)].map(ch => {
    const v = VARIANTES[ch];
    if (v) return "[" + v + v.toUpperCase() + "]";
    return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join(""));
  return new RegExp("(?<![\\p{L}\\p{N}])" + partes.join("[^\\p{L}\\p{N}]+") + "(?![\\p{L}\\p{N}])", "giu");
}
function escaparHTML(s) { return s.replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c])); }

function buscar() {
  const texto = $("buscar-input").value.trim();
  const palabras = texto.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const res = $("buscar-resultados");
  res.innerHTML = "";
  if (palabras.length < MIN_PALABRAS) {
    const faltan = MIN_PALABRAS - palabras.length;
    $("buscar-info").textContent = texto
      ? `Escribe ${faltan} palabra${faltan > 1 ? "s" : ""} más para buscar.`
      : "Busca una frase de 3 palabras o más, por ejemplo: «la luz de».";
    return;
  }
  if (!indice) construirIndice();
  const re = regexDeFrase(palabras);
  const hallados = [];
  for (const fila of indice) {
    re.lastIndex = 0;
    if (re.test(fila[3])) hallados.push(fila);
  }
  $("buscar-info").textContent = hallados.length
    ? `${hallados.length} resultado${hallados.length > 1 ? "s" : ""}` + (hallados.length > MAX_RESULTADOS ? ` · se muestran los primeros ${MAX_RESULTADOS}` : "")
    : "No hay versículos con esa frase.";
  const frag = document.createDocumentFragment();
  hallados.slice(0, MAX_RESULTADOS).forEach(([b, c, v, t]) => {
    const btn = document.createElement("button");
    btn.className = "resultado";
    re.lastIndex = 0;
    const marcado = escaparHTML(t).replace(re, m => `<mark>${m}</mark>`);
    btn.innerHTML = `<b>${NOMBRE[b]} ${c}:${v}</b><span>${marcado}</span>`;
    btn.addEventListener("click", () => { cerrarPaneles(); irA(b, c, v); });
    frag.appendChild(btn);
  });
  res.appendChild(frag);
}
let temporizador;
$("buscar-input").addEventListener("input", () => { clearTimeout(temporizador); temporizador = setTimeout(buscar, 350); });
$("buscar-input").addEventListener("keydown", e => { if (e.key === "Enter") { clearTimeout(temporizador); buscar(); e.target.blur(); } });
$("btn-buscar").addEventListener("click", () => {
  if (!biblia) return;
  abrirPanel("panel-buscar");
  $("buscar-input").focus();
});

// ---------- Ajustes: tamaño de letra y modo ----------
function leerAjustes() {
  try { return Object.assign({ tam: 18, modo: "claro" }, JSON.parse(localStorage.getItem(CLAVE_AJUSTES))); }
  catch (e) { return { tam: 18, modo: "claro" }; }
}
function aplicarAjustes(a) {
  document.documentElement.style.setProperty("--r-tam", a.tam + "px");
  if (a.modo === "oscuro") document.documentElement.setAttribute("data-modo", "oscuro");
  else document.documentElement.removeAttribute("data-modo");
  document.querySelector('meta[name="theme-color"]').content = a.modo === "oscuro" ? "#34303d" : "#fff5f7";
  $("tam").value = a.tam;
  document.querySelectorAll(".modo").forEach(b => b.classList.toggle("activo", b.dataset.modo === a.modo));
  try { localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(a)); } catch (e) {}
}
let ajustes = leerAjustes();
aplicarAjustes(ajustes);
// Al cambiar el tamaño, mantiene a la vista el versículo que estabas leyendo
function versiculoVisible() {
  for (const v of lector.querySelectorAll(".vs")) {
    const r = v.getBoundingClientRect();
    if (r.bottom > 80) return [v, r.top];
  }
  return null;
}
$("tam").addEventListener("input", (e) => {
  const ancla = versiculoVisible();
  ajustes.tam = +e.target.value;
  aplicarAjustes(ajustes);
  if (ancla) window.scrollBy(0, ancla[0].getBoundingClientRect().top - ancla[1]);
});
document.querySelectorAll(".modo").forEach(b => b.addEventListener("click", () => { ajustes.modo = b.dataset.modo; aplicarAjustes(ajustes); }));
$("btn-ajustes").addEventListener("click", () => { $("velo").hidden = false; $("panel-ajustes").hidden = false; });

// Si llegaste desde un plan de estudio, la flecha atrás vuelve al plan
(function () {
  const volver = document.querySelector('.rbar a[href="index.html"]');
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (volver && ref && ref.origin === location.origin && ref.pathname.endsWith("planes.html")) {
      volver.addEventListener("click", (e) => { e.preventDefault(); history.back(); });
    }
  } catch (e) {}
})();

// ---------- Inicio ----------
function iniciarLectura() {
  // biblia.html#JHN.3.16 abre ese pasaje; si no, el último leído; si no, Génesis 1
  const h = decodeURIComponent(location.hash.slice(1)).split(".");
  if (h[0] && biblia[h[0].toUpperCase()]) {
    irA(h[0].toUpperCase(), +h[1] || 1, +h[2] || 0);
    sincronizar();
    return;
  }
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem(CLAVE_POSICION)); } catch (e) {}
  if (pos && biblia[pos.b] && biblia[pos.b][pos.c]) irA(pos.b, pos.c);
  else irA(orden[0], 1);
  sincronizar();
}

cargarBiblia();
