// ===== Mi Diario — Subrayados y comentarios en el lector =====
// Usa lo de lector.js: idLibro, libro, tipo, cap, total, nombreCap, mostrarCapitulo, irAPagina, aviso, abrirHoja, cerrarHojas.
const SB = (() => {
  const COLORES = Libros.COLORES_SB;
  const capas = new Map();   // página del PDF → su capa de texto
  let rangoSel = null, contSel = null, sbAbierto = null;
  let colorUltimo = Number(localStorage.getItem("miDiario.subrayados.ultimoColor")) || 0;

  // ---------- Posición del texto: distancia en caracteres desde el inicio del capítulo o de la página ----------
  function offsets(cont, rango) {
    const r = document.createRange();
    r.setStart(cont, 0);
    r.setEnd(rango.startContainer, rango.startOffset);
    const a = r.toString().length;
    return { a, b: a + rango.toString().length };
  }
  function rangoDesde(cont, a, b) {
    const w = document.createTreeWalker(cont, NodeFilter.SHOW_TEXT);
    let pos = 0, n, ini = null, fin = null;
    while ((n = w.nextNode())) {
      const len = n.nodeValue.length;
      if (!ini && a <= pos + len) ini = [n, Math.max(0, a - pos)];
      if (b <= pos + len) { fin = [n, Math.max(0, b - pos)]; break; }
      pos += len;
    }
    if (!ini) return null;
    const r = document.createRange();
    r.setStart(ini[0], ini[1]);
    if (fin) r.setEnd(fin[0], fin[1]); else r.setEnd(ini[0], ini[0].nodeValue.length);
    return r;
  }

  // ---------- Pintar los subrayados ----------
  function limpiar(cont) {
    cont.querySelectorAll("mark.sb").forEach(m => m.replaceWith(...m.childNodes));
    cont.normalize();
  }
  function marcar(cont, a, b, id, s) {
    const w = document.createTreeWalker(cont, NodeFilter.SHOW_TEXT);
    let pos = 0, n;
    const tramos = [];
    while ((n = w.nextNode())) {
      const len = n.nodeValue.length;
      const ini = Math.max(a, pos), fin = Math.min(b, pos + len);
      if (fin > ini) tramos.push([n, ini - pos, fin - pos]);
      pos += len;
      if (pos >= b) break;
    }
    const marcas = [];
    tramos.forEach(([n, i, f]) => {
      if (!n.nodeValue.slice(i, f).trim() && tramos.length > 1) return;
      let t = n;
      if (i > 0) t = t.splitText(i);
      if (f - i < t.nodeValue.length) t.splitText(f - i);
      const m = document.createElement("mark");
      m.className = "sb";
      m.dataset.id = id;
      m.style.setProperty("--sb", COLORES[s.c] || COLORES[0]);
      t.parentNode.insertBefore(m, t);
      m.appendChild(t);
      marcas.push(m);
    });
    if (marcas.length) {
      const ult = marcas[marcas.length - 1];
      ult.classList.add("sb-fin");
      if (s.com) ult.classList.add("con-com");
    }
  }
  const posDe = (s) => { try { return JSON.parse(s.pos || "{}"); } catch (e) { return {}; } };
  function aplicarEPUB() {
    const cont = document.querySelector("#epub .epub-texto");
    if (!cont) return;
    limpiar(cont);
    Libros.subrayadosVivos(idLibro).map(([id, s]) => [id, s, posDe(s)]).filter(([, , p]) => p.c === cap)
      .sort((x, y) => y[2].a - x[2].a).forEach(([id, s, p]) => marcar(cont, p.a, p.b, id, s));
  }
  function aplicarPDF(n) {
    const capa = capas.get(n);
    if (!capa || !capa.isConnected) { capas.delete(n); return; }
    limpiar(capa);
    Libros.subrayadosVivos(idLibro).map(([id, s]) => [id, s, posDe(s)]).filter(([, , p]) => p.p === n)
      .sort((x, y) => y[2].a - x[2].a).forEach(([id, s, p]) => marcar(capa, p.a, p.b, id, s));
  }
  function reaplicar() {
    if (tipo === "epub") aplicarEPUB();
    else [...capas.keys()].forEach(aplicarPDF);
  }
  window.alPintarCapitulo = aplicarEPUB;
  window.alPintarPagina = (n, capa) => { capas.set(n, capa); aplicarPDF(n); };

  // ---------- Seleccionar texto → barra de colores ----------
  const barra = $("barra-sb");
  barra.querySelectorAll("button[data-c]").forEach(b => { b.style.background = COLORES[Number(b.dataset.c)]; });
  function contenedorDe(r) {
    if (tipo === "epub") {
      const c = document.querySelector("#epub .epub-texto");
      return c && c.contains(r.startContainer) && c.contains(r.endContainer) ? c : null;
    }
    const el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    const capa = el && el.closest(".textLayer");
    return capa && capa.contains(r.endContainer) ? capa : null;
  }
  let tSel;
  document.addEventListener("selectionchange", () => { clearTimeout(tSel); tSel = setTimeout(revisarSeleccion, 200); });
  function revisarSeleccion() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !String(s).trim()) { barra.hidden = true; return; }
    const r = s.getRangeAt(0);
    const cont = contenedorDe(r);
    if (!cont) { barra.hidden = true; return; }
    rangoSel = r.cloneRange();
    contSel = cont;
    barra.hidden = false;
  }
  barra.querySelectorAll("button").forEach(b => {
    b.addEventListener("pointerdown", e => e.preventDefault());
    b.addEventListener("mousedown", e => e.preventDefault());
  });
  function crear(c) {
    if (!rangoSel || !contSel) return null;
    const { a, b } = offsets(contSel, rangoSel);
    const texto = rangoSel.toString().replace(/\s+/g, " ").trim();
    if (!texto) return null;
    let pos, lu;
    if (tipo === "epub") { pos = { c: cap, a, b }; lu = nombreCap(cap); }
    else { const n = Number(contSel.closest(".pag").dataset.n); pos = { p: n, a, b }; lu = "Pág. " + n; }
    const id = Libros.nuevoIdSb();
    Libros.guardarSubrayado(id, { libro: idLibro, ti: libro.n, c, x: texto.slice(0, 5000), com: "", pos: JSON.stringify(pos), lu });
    colorUltimo = c;
    try { localStorage.setItem("miDiario.subrayados.ultimoColor", String(c)); } catch (e) {}
    getSelection().removeAllRanges();
    barra.hidden = true;
    rangoSel = contSel = null;
    reaplicar();
    return id;
  }
  barra.querySelectorAll("button[data-c]").forEach(b => b.addEventListener("click", () => { if (crear(Number(b.dataset.c)) != null) aviso("Subrayado"); }));
  $("sb-comentar").addEventListener("click", () => {
    const id = crear(colorUltimo);
    if (id) { abrir(id); setTimeout(() => $("sb-com").focus(), 250); }
  });

  // ---------- Hoja de un subrayado ----------
  function pintarColores() {
    const s = Libros.subrayado(sbAbierto);
    const nombres = Libros.nombresColores();
    const cont = $("sb-colores");
    cont.innerHTML = "";
    COLORES.forEach((col, i) => {
      const b = document.createElement("button");
      b.className = s && s.c === i ? "activo" : "";
      b.innerHTML = `<i style="background:${col}"></i><span></span>`;
      b.querySelector("span").textContent = nombres[i];
      b.addEventListener("click", () => {
        Libros.guardarSubrayado(sbAbierto, { c: i });
        colorUltimo = i;
        $("sb-texto").style.setProperty("--sb", col);
        pintarColores();
        reaplicar();
      });
      cont.appendChild(b);
    });
  }
  function abrir(id) {
    const s = Libros.subrayado(id);
    if (!s || s.borrado) return;
    sbAbierto = id;
    $("sb-texto").textContent = "“" + s.x + "”";
    $("sb-texto").style.setProperty("--sb", COLORES[s.c] || COLORES[0]);
    $("sb-lugar").textContent = s.lu || "";
    $("sb-com").value = s.com || "";
    pintarColores();
    abrirHoja("hoja-sb");
  }
  function guardarComentario() {
    if (!sbAbierto) return;
    const s = Libros.subrayado(sbAbierto);
    const com = $("sb-com").value.trim();
    if (s && !s.borrado && com !== (s.com || "")) { Libros.guardarSubrayado(sbAbierto, { com }); reaplicar(); }
  }
  $("sb-listo").addEventListener("click", () => { guardarComentario(); cerrarHojas(); sbAbierto = null; });
  $("velo").addEventListener("click", () => { guardarComentario(); sbAbierto = null; });
  $("sb-borrar").addEventListener("click", () => {
    if (!sbAbierto || !confirm("¿Borrar este subrayado" + ($("sb-com").value.trim() ? " y su comentario" : "") + "?")) return;
    Libros.borrarSubrayado(sbAbierto);
    sbAbierto = null;
    cerrarHojas();
    reaplicar();
    aviso("Subrayado borrado");
  });

  // ---------- Enviar a un apunte ----------
  const leerLS2 = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  function pintarApuntes() {
    const indice = leerLS2("miDiario.apuntes.indice"), carpetas = leerLS2("miDiario.apuntes.carpetas");
    const q = $("ap-buscar").value.trim().toLowerCase();
    const lista = Object.entries(indice).filter(([, a]) => a && !a.borrado && (!q || (a.ti || "").toLowerCase().includes(q)))
      .sort((x, y) => (y[1].t || 0) - (x[1].t || 0)).slice(0, 40);
    const cont = $("ap-lista");
    cont.innerHTML = lista.length ? "" : '<p class="sb-lugar">' + (Object.keys(indice).length ? "Ningún apunte con ese nombre." : "Todavía no hay apuntes en este celular. Abre Apuntes una vez para que se carguen.") + "</p>";
    lista.forEach(([id, a]) => {
      const b = document.createElement("button");
      b.innerHTML = "<span></span><small></small>";
      b.querySelector("span").textContent = a.ti || "Sin título";
      const c = carpetas[a.ca];
      b.querySelector("small").textContent = c && !c.borrado ? c.n : "Sin carpeta";
      b.addEventListener("click", () => enviar(id, a.ti || "Sin título"));
      cont.appendChild(b);
    });
  }
  $("ap-buscar").addEventListener("input", pintarApuntes);
  let sbParaEnviar = null;
  $("sb-apunte").addEventListener("click", () => {
    guardarComentario();
    sbParaEnviar = sbAbierto;
    if (!Nube.activa()) { aviso("Para enviar a un apunte necesitas estar conectada."); return; }
    $("hoja-sb").hidden = true;
    $("ap-buscar").value = "";
    pintarApuntes();
    abrirHoja("hoja-apunte");
  });
  async function enviar(idApunte, titulo) {
    const s = Libros.subrayado(sbParaEnviar);
    if (!s) return;
    const pend = leerLS2("miDiario.apuntes.pendientes");
    if (pend[idApunte]) { aviso("Ese apunte tiene cambios sin guardar en Docs. Abre Apuntes un momento y vuelve a intentarlo.", 4000); return; }
    const p = posDe(s);
    const bloque = { t: "q", l: libro.n, id: idLibro, lu: s.lu || "", c: s.c || 0, p: tipo === "pdf" ? "p" + p.p : "c" + p.c + ".a" + p.a, r: [[s.x, ""]] };
    aviso("Enviando…", 8000);
    try {
      await Nube.llamar("apuntes.agregarCita", { id: idApunte, bloque });
      cerrarHojas();
      aviso("Agregado al final de «" + titulo + "»", 3000);
    } catch (e) {
      aviso(e.sinConexion ? "Sin conexión. Inténtalo de nuevo." : /desconocida/i.test(e.message) ? "Falta actualizar el script de Google" : e.message, 4000);
    }
  }

  // ---------- Ir a un lugar (desde la lista de subrayados o una cita de un apunte) ----------
  async function irA(pos, idSb) {
    if (tipo === "pdf") {
      if (!pos.p) return;
      irAPagina(pos.p, 0, true);
      // cuando la página tenga su capa de texto, se centra el subrayado
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 150));
        const m = idSb && document.querySelector(`mark.sb[data-id="${idSb}"]`);
        if (m) { m.scrollIntoView({ block: "center" }); destellar(idSb); return; }
        if (!idSb && capas.get(pos.p) && pos.a != null) break;
      }
      return;
    }
    if (pos.c == null) return;
    if (pos.c !== cap) await mostrarCapitulo(pos.c, 0);
    const m = idSb && document.querySelector(`mark.sb[data-id="${idSb}"]`);
    if (m) { m.scrollIntoView({ block: "center" }); destellar(idSb); return; }
    const cont = document.querySelector("#epub .epub-texto");
    const r = cont && pos.a != null ? rangoDesde(cont, pos.a, pos.a + 1) : null;
    if (r) { const rect = r.getBoundingClientRect(); window.scrollTo({ top: window.scrollY + rect.top - window.innerHeight * 0.35 }); }
  }
  function destellar(id) {
    document.querySelectorAll(`mark.sb[data-id="${id}"]`).forEach(m => { m.animate([{ outline: "3px solid rgba(63,58,77,.6)" }, { outline: "3px solid transparent" }], { duration: 1600 }); });
  }

  async function alAbrir() {
    $("btn-sb").href = "subrayados.html?libro=" + encodeURIComponent(idLibro);
    const prm = new URLSearchParams(location.search);
    // subrayados hechos en otro aparato
    Libros.sincronizarSubrayados().then(reaplicar).catch(() => {});
    const idSb = prm.get("sb"), ir = prm.get("ir");
    if (idSb && Libros.subrayado(idSb)) await irA(posDe(Libros.subrayado(idSb)), idSb);
    else if (ir) {
      const m = ir.match(/^p(\d+)$/), m2 = ir.match(/^c(\d+)\.a(\d+)$/);
      if (m) await irA({ p: Number(m[1]) });
      else if (m2) await irA({ c: Number(m2[1]), a: Number(m2[2]) });
    }
    if (idSb || ir) history.replaceState(null, "", "lector.html?id=" + encodeURIComponent(idLibro));
  }

  return { abrir, alAbrir, reaplicar };
})();
window.SB = SB;
