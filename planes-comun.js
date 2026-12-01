// ===== Mi Diario — funciones de planes compartidas por el editor y el celular =====
(function (global) {
  const nuevoId = (p) => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const contarPalabras = (bloques) => bloques.reduce((n, [, x]) => n + x.split(/\s+/).filter(Boolean).length, 0);
  const minutos = (bloques) => Math.max(1, Math.round(contarPalabras(bloques) / 200));

  /**
   * Arma un plan a partir de los párrafos del Doc: [[nivel, texto], ...]
   * nivel 1 = mensaje, 2 = título, 3 = subtítulo, 0 = texto normal.
   * unidad: qué nivel de título empieza un día (3, 2 o 1).
   */
  function armarPlan(parrafos, unidad, nombre, origen) {
    // 1) separar en mensajes (Título 1)
    const grupos = [];
    let g = null;
    parrafos.forEach(([nivel, texto]) => {
      if (nivel === 1 || !g) {
        g = { id: nuevoId("g"), titulo: nivel === 1 ? texto : (nombre || "Plan"), lecturas: "", parrafos: [] };
        grupos.push(g);
        if (nivel === 1) return;
      }
      const lectura = nivel === 0 && !g.lecturas ? Refs.detectarLectura(texto) : null;
      if (lectura) { g.lecturas = lectura; return; }
      g.parrafos.push([nivel, texto]);
    });

    // 2) separar cada mensaje en días
    grupos.forEach(gr => {
      const dias = [];
      let dia = null, seccion = "";
      const tieneTexto = (d) => d.bloques.some(([n]) => n === 0);
      const tieneTitulo = (d, n) => d.bloques.some(([x]) => n ? x === n : x > 0);
      const abrir = () => { dia = { id: nuevoId("d"), titulo: "", seccion, bloques: [], tareas: [] }; dias.push(dia); };
      gr.parrafos.forEach(([nivel, texto]) => {
        if (nivel === 2) seccion = texto;
        // Se empieza un día nuevo en cada título del nivel elegido (y en los títulos de nivel
        // superior), pero la introducción de un mensaje o de una sección se queda con el
        // primer día que viene después.
        let corta = false;
        if (dia && unidad > 1 && nivel >= 2 && nivel <= unidad && tieneTexto(dia) && tieneTitulo(dia)) {
          corta = nivel < unidad || tieneTitulo(dia, unidad);
        }
        if (!dia || corta) abrir();
        if (nivel === 2) dia.seccion = texto;
        if (nivel === unidad && unidad > 1) dia.titulo = texto;
        dia.bloques.push([nivel, texto]);
      });
      if (!dias.length) abrir();
      dias.forEach((d, i) => {
        if (unidad === 1) { d.titulo = gr.titulo; d.seccion = ""; }
        if (!d.titulo) d.titulo = d.seccion || (dias.length > 1 ? `Parte ${i + 1}` : gr.titulo);
      });
      gr.dias = dias;
      delete gr.parrafos;
    });

    return {
      id: nuevoId("p"),
      nombre: nombre || (origen && origen.titulo) || "Plan de estudio",
      origen: origen || null,
      unidad,
      creado: Date.now(),
      grupos
    };
  }

  // Une el día i con el siguiente dentro de un mensaje
  function unirDias(grupo, i) {
    const a = grupo.dias[i], b = grupo.dias[i + 1];
    if (!a || !b) return;
    a.bloques = a.bloques.concat(b.bloques);
    a.tareas = (a.tareas || []).concat(b.tareas || []);
    if (!a.lecturas && b.lecturas) a.lecturas = b.lecturas;
    grupo.dias.splice(i + 1, 1);
  }

  // Partes que se pueden marcar en un día
  function partesDia(plan, grupo, dia) {
    const partes = [];
    const lect = dia.lecturas || grupo.lecturas;
    if (lect && Refs.parse(lect).refs.length) partes.push(`${dia.id}|lec`);
    if (dia.bloques && dia.bloques.some(([n]) => n === 0)) partes.push(`${dia.id}|est`);
    (dia.tareas || []).forEach((_, i) => partes.push(`${dia.id}|t${i}`));
    return partes;
  }

  global.Planes = { armarPlan, unirDias, partesDia, minutos, contarPalabras, nuevoId };
})(typeof window !== "undefined" ? window : globalThis);
