// ===== Mi Diario — Libros: datos compartidos por la biblioteca y el lector =====
// Requiere nube.js (y JSZip para leer EPUB).

const Libros = (() => {
  const CLAVE = "miDiario.libros";
  const CLAVE_DESC = "miDiario.libros.descargados";
  const PALETA = ["#92a1c3", "#f3a0ad", "#cca1c9", "#bed1e3", "#bfdccf", "#ffd3dd"];

  // ---------- IndexedDB (la misma base que usan los apuntes) ----------
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((ok, mal) => {
      const r = indexedDB.open("miDiario", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("datos");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
    return dbP;
  }
  async function dbLeer(k) {
    const d = await db();
    return new Promise((ok, mal) => { const r = d.transaction("datos").objectStore("datos").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  }
  async function dbGuardar(k, v) {
    const d = await db();
    return new Promise((ok, mal) => { const t = d.transaction("datos", "readwrite"); t.objectStore("datos").put(v, k); t.oncomplete = () => ok(); t.onerror = () => mal(t.error); });
  }
  async function dbBorrar(k) {
    const d = await db();
    return new Promise((ok, mal) => { const t = d.transaction("datos", "readwrite"); t.objectStore("datos").delete(k); t.oncomplete = () => ok(); t.onerror = () => mal(t.error); });
  }

  // ---------- Estado local ----------
  const leerLS = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } };
  let datos = leerLS(CLAVE, { libros: [], estantes: [], estados: {}, carpeta: "" });
  let descargados = leerLS(CLAVE_DESC, {});
  const guardarDatos = () => { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {} };
  const guardarDesc = () => { try { localStorage.setItem(CLAVE_DESC, JSON.stringify(descargados)); } catch (e) {} };
  const ahoraT = (prev) => Math.max(Date.now(), ((prev && prev.t) || 0) + 1);

  const estado = (id) => datos.estados[id] || { estado: "porleer", pos: "", av: 0, portada: "", t: 0 };
  function cambiar(id, cambios) {
    const prev = estado(id);
    datos.estados[id] = Object.assign({}, prev, cambios, { t: ahoraT(prev) });
    guardarDatos();
    programarSync();
  }

  // ---------- Sincronización ----------
  let tSync = null, sincronizando = null;
  function programarSync(ms) {
    if (!Nube.activa()) return;
    clearTimeout(tSync);
    tSync = setTimeout(sincronizar, ms == null ? 4000 : ms);
  }
  async function sincronizar() {
    if (!Nube.activa() || !Nube.claveGuardada()) return false;
    if (sincronizando) return sincronizando;
    clearTimeout(tSync);
    sincronizando = (async () => {
      const enviados = JSON.stringify(datos.estados);
      const r = await Nube.llamar("libros.sincronizar", { estados: datos.estados });
      // lo que cambió aquí mientras se subía, se conserva
      const locales = datos.estados;
      const fusion = Object.assign({}, r.estados || {});
      Object.keys(locales).forEach(id => { if (!fusion[id] || (locales[id].t || 0) > (fusion[id].t || 0)) fusion[id] = locales[id]; });
      datos = { libros: r.libros || [], estantes: r.estantes || [], estados: fusion, carpeta: r.carpeta || "" };
      guardarDatos();
      if (JSON.stringify(datos.estados) !== enviados) programarSync();
      return true;
    })();
    try { return await sincronizando; } finally { sincronizando = null; }
  }

  // ---------- Descargar y quitar del celular ----------
  const deBase64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  async function descargar(id, alAvanzar) {
    let partes = 1, total = 0;
    const trozos = [];
    for (let i = 0; i < partes; i++) {
      const r = await Nube.llamar("libros.descargar", { id, parte: i });
      partes = r.partes; total = r.total;
      trozos.push(deBase64(r.datos));
      if (alAvanzar) alAvanzar((i + 1) / partes);
    }
    const todo = new Uint8Array(total);
    let pos = 0;
    trozos.forEach(t => { todo.set(t, pos); pos += t.length; });
    await dbGuardar("libro:" + id, todo.buffer);
    descargados[id] = total;
    guardarDesc();
    return todo.buffer;
  }
  async function archivo(id) {
    const b = await dbLeer("libro:" + id);
    if (!b && descargados[id]) { delete descargados[id]; guardarDesc(); }
    return b || null;
  }
  async function quitar(id) {
    await dbBorrar("libro:" + id);
    await dbBorrar("libroinfo:" + id);
    delete descargados[id];
    guardarDesc();
  }
  const bytesEnCelular = () => Object.values(descargados).reduce((a, b) => a + (b || 0), 0);
  const formatoMB = (b) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1048576).toFixed(1).replace(".", ",") + " MB");

  // ---------- Portadas ----------
  function colorDe(id) { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETA[h % PALETA.length]; }
  // portada armada con el título sobre un color de la paleta
  function portadaGenerada(titulo, id) {
    const d = document.createElement("div");
    d.className = "portada generada";
    d.style.background = colorDe(id);
    const s = document.createElement("span");
    s.textContent = titulo;
    d.appendChild(s);
    return d;
  }
  // devuelve un dataURL de la portada guardada en Drive (con copia en el celular), o null
  async function portada(id) {
    const e = estado(id);
    if (!e.portada) return null;
    const cache = await dbLeer("portada:" + id).catch(() => null);
    if (cache && cache.portada === e.portada) return cache.url;
    if (!Nube.activa()) return null;
    try {
      const r = await Nube.llamar("libros.leerPortada", { portada: e.portada });
      if (!r.datos) return null;
      const url = "data:" + (r.mime || "image/jpeg") + ";base64," + r.datos;
      await dbGuardar("portada:" + id, { portada: e.portada, url });
      return url;
    } catch (err) { return null; }
  }
  // achica una imagen (archivo, blob o canvas) a JPEG de 360 px de ancho
  async function aJPEG(fuente) {
    let img = fuente;
    if (!(fuente instanceof HTMLCanvasElement)) {
      const url = URL.createObjectURL(fuente);
      img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error("No pude leer esa imagen.")); i.src = url; });
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const w = Math.min(360, w0), h = Math.round(h0 * w / w0);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.82);
  }
  async function subirPortada(id, fuente) {
    const url = await aJPEG(fuente);
    const e = estado(id);
    const libro = datos.libros.find(l => l.id === id);
    const r = await Nube.llamar("libros.portada", { id, imagen: url.split(",")[1], mime: "image/jpeg", titulo: libro ? libro.n : id, anterior: e.portada || "" });
    await dbGuardar("portada:" + id, { portada: r.portada, url });
    cambiar(id, { portada: r.portada });
    return url;
  }
  async function quitarPortada(id) {
    const e = estado(id);
    if (e.portada) await Nube.llamar("libros.portada", { id, quitar: true, anterior: e.portada });
    await dbBorrar("portada:" + id);
    cambiar(id, { portada: "" });
  }

  // ---------- EPUB: lectura del paquete ----------
  const resolver = (base, rel) => {
    rel = decodeURIComponent(String(rel || "").split("#")[0]);
    if (!rel) return base;
    const partes = (rel.startsWith("/") ? [] : base.split("/").slice(0, -1)).concat(rel.replace(/^\//, "").split("/"));
    const out = [];
    partes.forEach(p => { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); });
    return out.join("/");
  };
  const xml = (txt) => new DOMParser().parseFromString(txt, "application/xml");
  async function abrirEPUB(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const leerTxt = async (ruta) => { const f = zip.file(ruta); return f ? f.async("string") : null; };
    const cont = xml(await leerTxt("META-INF/container.xml") || "");
    const rf = cont.getElementsByTagName("rootfile")[0];
    if (!rf) throw new Error("Este EPUB está dañado (no encuentro su índice).");
    const rutaOPF = rf.getAttribute("full-path");
    const opf = xml(await leerTxt(rutaOPF));
    const manifest = {};
    [...opf.getElementsByTagName("item")].forEach(it => {
      manifest[it.getAttribute("id")] = { ruta: resolver(rutaOPF, it.getAttribute("href")), tipo: it.getAttribute("media-type") || "", props: it.getAttribute("properties") || "" };
    });
    const spine = [...opf.getElementsByTagName("itemref")].map(r => manifest[r.getAttribute("idref")]).filter(x => x && /html|xml/.test(x.tipo)).map(x => x.ruta);
    const titulo = (opf.getElementsByTagName("dc:title")[0] || opf.getElementsByTagName("title")[0] || {}).textContent || "";
    // portada: properties="cover-image" (EPUB 3) o <meta name="cover"> (EPUB 2)
    let rutaPortada = (Object.values(manifest).find(m => /cover-image/.test(m.props)) || {}).ruta || "";
    if (!rutaPortada) {
      const meta = [...opf.getElementsByTagName("meta")].find(m => m.getAttribute("name") === "cover");
      const it = meta && manifest[meta.getAttribute("content")];
      if (it && /image/.test(it.tipo)) rutaPortada = it.ruta;
    }
    // índice: nav (EPUB 3) o toc.ncx (EPUB 2)
    let toc = [];
    const nav = Object.values(manifest).find(m => /\bnav\b/.test(m.props));
    if (nav) {
      const doc = new DOMParser().parseFromString(await leerTxt(nav.ruta) || "", "text/html");
      const n = doc.querySelector('nav[epub\\:type="toc"], nav[*|type="toc"]') || doc.querySelector("nav");
      if (n) toc = [...n.querySelectorAll("a[href]")].map(a => ({ t: a.textContent.trim(), ruta: resolver(nav.ruta, a.getAttribute("href")), nivel: a.closest("ol ol") ? 1 : 0 }));
    }
    if (!toc.length) {
      const ncx = Object.values(manifest).find(m => /ncx/.test(m.tipo));
      if (ncx) {
        const d = xml(await leerTxt(ncx.ruta) || "");
        toc = [...d.getElementsByTagName("navPoint")].map(np => ({
          t: (np.getElementsByTagName("text")[0] || {}).textContent || "",
          ruta: resolver(ncx.ruta, (np.getElementsByTagName("content")[0] || { getAttribute: () => "" }).getAttribute("src")),
          nivel: np.parentNode && np.parentNode.nodeName === "navPoint" ? 1 : 0
        }));
      }
    }
    toc = toc.map(x => Object.assign(x, { cap: spine.indexOf(x.ruta) })).filter(x => x.cap >= 0 && x.t);
    return { zip, spine, toc, titulo, rutaPortada, leerTxt };
  }
  async function portadaEPUB(buffer) {
    try {
      const ep = await abrirEPUB(buffer);
      if (!ep.rutaPortada || !ep.zip.file(ep.rutaPortada)) return null;
      return await ep.zip.file(ep.rutaPortada).async("blob");
    } catch (e) { return null; }
  }

  // ---------- PDF.js (se carga solo cuando hace falta) ----------
  const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/build/";
  let pdfjsP = null;
  function pdfjs() {
    if (!pdfjsP) pdfjsP = import(PDFJS + "pdf.min.mjs").then(m => { m.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs"; return m; })
      .catch(e => { pdfjsP = null; throw new Error("No pude cargar el lector de PDF (¿sin internet?)."); });
    return pdfjsP;
  }
  // dibuja la primera página de un PDF en un canvas (para usarla de portada)
  async function primeraPaginaPDF(buffer) {
    const lib = await pdfjs();
    const tarea = lib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
    const pdf = await tarea.promise;
    const pag = await pdf.getPage(1);
    const v0 = pag.getViewport({ scale: 1 });
    const vp = pag.getViewport({ scale: 360 / v0.width });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pag.render({ canvasContext: c.getContext("2d"), viewport: vp, canvas: c }).promise;
    try { await tarea.destroy(); } catch (e) {}
    return c;
  }

  // ---------- Subrayados ----------
  const CLAVE_SB = "miDiario.subrayados";
  const COLORES_SB = ["#f3a0ad", "#bed1e3", "#92a1c3", "#cca1c9", "#bfdccf"];   // los mismos de la Biblia
  const NOMBRES_SB = ["Promesas", "Oración", "Enseñanza", "Me encanta", "Menta"];
  let sb = leerLS(CLAVE_SB, {});
  const guardarSb = () => { try { localStorage.setItem(CLAVE_SB, JSON.stringify(sb)); } catch (e) {} };
  function nombresColores() {
    const n = leerLS("miDiario.biblia.categorias", []);
    return NOMBRES_SB.map((x, i) => (n[i] && String(n[i]).trim()) || x);
  }
  const subrayadosVivos = (libro) => Object.entries(sb).filter(([, s]) => !s.borrado && (!libro || s.libro === libro));
  function guardarSubrayado(id, datos) {
    const prev = sb[id];
    sb[id] = Object.assign({}, prev && !prev.borrado ? prev : {}, datos, { t: ahoraT(prev) });
    delete sb[id].borrado;
    guardarSb();
    programarSyncSb();
    return sb[id];
  }
  function borrarSubrayado(id) {
    sb[id] = { borrado: true, t: ahoraT(sb[id]) };
    guardarSb();
    programarSyncSb();
  }
  let tSb = null, sbEnCurso = null;
  function programarSyncSb(ms) { if (!Nube.activa()) return; clearTimeout(tSb); tSb = setTimeout(sincronizarSubrayados, ms == null ? 2500 : ms); }
  async function sincronizarSubrayados() {
    if (!Nube.activa() || !Nube.claveGuardada()) return false;
    if (sbEnCurso) return sbEnCurso;
    clearTimeout(tSb);
    sbEnCurso = (async () => {
      const enviados = JSON.stringify(sb);
      const r = await Nube.llamar("subrayados.sincronizar", { subrayados: sb });
      const fusion = Object.assign({}, r.subrayados || {});
      Object.keys(sb).forEach(id => { if (!fusion[id] || (sb[id].t || 0) > (fusion[id].t || 0)) fusion[id] = sb[id]; });
      sb = fusion;
      guardarSb();
      if (JSON.stringify(sb) !== enviados) programarSyncSb();
      return true;
    })();
    try { return await sbEnCurso; } finally { sbEnCurso = null; }
  }
  const nuevoIdSb = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  return {
    COLORES_SB, nombresColores, subrayadosVivos, subrayado: (id) => sb[id], guardarSubrayado, borrarSubrayado,
    sincronizarSubrayados, nuevoIdSb,
    pdfjs, primeraPaginaPDF,
    get datos() { return datos; }, estado, cambiar, sincronizar, programarSync,
    descargar, archivo, quitar, estaDescargado: (id) => !!descargados[id], bytesEnCelular, formatoMB,
    portada, portadaGenerada, subirPortada, quitarPortada, colorDe,
    abrirEPUB, portadaEPUB, resolver, dbLeer, dbGuardar
  };
})();
