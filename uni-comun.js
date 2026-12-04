// ===== Mi Diario — Universidad: malla, registros de notas y cálculos =====
// Lo usan universidad.js y calendario.js. Requiere nube.js.

const Uni = (() => {
  // Malla de Ingeniería Civil Biomédica UV (Malla Oficial BME2024).
  // Los requisitos juntan los de la planilla de la intranet y los de la app de la universidad.
  // s = semestre (12 = materias anuales), cr = créditos, req = requisitos
  const MALLA = [
    ["MAT111", "Fundamentos de Matemáticas", 1, 8, []],
    ["PRO111", "Fundamentos de Programación", 1, 5, []],
    ["QUI121", "Química para Ingeniería", 1, 5, []],
    ["ING111", "Desafíos de Ingeniería", 1, 6, []],
    ["CFG111", "Desarrollo Personal", 1, 5, []],
    ["MAT121", "Cálculo Diferencial", 2, 6, ["MAT111"]],
    ["MAT122", "Álgebra", 2, 8, ["MAT111"]],
    ["FIS111", "Fundamentos de Física", 2, 6, []],
    ["PRO121", "Programación", 2, 5, ["PRO111"]],
    ["ING122", "Ingeniería, Innovación y Emprendimiento", 2, 6, ["ING111"]],
    ["MAT211", "Cálculo Integral y Series", 3, 6, ["MAT121"]],
    ["MAT212", "Álgebra Lineal", 3, 6, ["MAT122"]],
    ["FIS211", "Física Mecánica", 3, 6, ["FIS111", "MAT121"]],
    ["BME211", "Gestión de Datos de Salud", 3, 4, ["PRO111", "PRO121"]],
    ["BME212", "Biología Celular", 3, 4, ["QUI121"]],
    ["TIUV211", "Taller de Integración Perfil Sello UV I", 3, 4, ["PRO111", "PRO121"]],
    ["MAT221", "Cálculo en Varias Variables", 4, 6, ["MAT211", "MAT212"]],
    ["MAT222", "Ecuaciones Diferenciales Ordinarias", 4, 6, ["MAT211", "MAT212"]],
    ["FIS221", "Física Electromagnetismo", 4, 6, ["FIS211", "MAT211", "MAT121"]],
    ["BME221", "Estadística Computacional", 4, 6, ["MAT121", "PRO111"]],
    ["BME222", "Fisiología de Sistemas I", 4, 4, ["BME212"]],
    ["BME223", "Inglés", 4, 2, ["CFG111"]],
    ["BME311", "Electrónica Analógica", 5, 6, ["MAT222", "FIS221"]],
    ["BME312", "Laboratorio de Electrónica Analógica", 5, 4, ["MAT222", "FIS221"]],
    ["FIS311", "Física Calor y Ondas", 5, 6, ["FIS211", "MAT211"]],
    ["BME313", "Métodos Numéricos y Optimización", 5, 6, ["BME211", "MAT212"]],
    ["BME314", "Fisiología de Sistemas II", 5, 6, ["BME212"]],
    ["TIUV311", "Taller de Integración Perfil Sello UV II", 5, 2, ["BME211"]],
    ["BME321", "Electrónica Digital", 6, 6, ["PRO111"]],
    ["BME322", "Laboratorio de Electrónica Digital", 6, 4, ["PRO111", "BME312"]],
    ["BME323", "Mediciones Biomédicas", 6, 5, ["BME311", "BME212"]],
    ["BME324", "Gráfica en Ingeniería", 6, 6, ["FIS211"]],
    ["BME325", "Gestión de Organizaciones de Salud", 6, 4, ["BME211"]],
    ["BME326", "Salud Pública y Sistema de Salud", 6, 5, ["BME211", "TIUV311"]],
    ["BME411", "Equipos Médicos I", 7, 6, ["PRO111", "BME311", "BME314"]],
    ["BME412", "Ingeniería de Control Automático", 7, 4, ["PRO111", "MAT222"]],
    ["BME413", "Señales y Sistemas", 7, 6, ["BME221", "MAT222", "BME222", "MAT221"]],
    ["BME414", "Redes de Datos y Comunicaciones", 7, 4, ["BME211"]],
    ["BME415", "Ingeniería y Seguridad Hospitalaria", 7, 4, ["BME311"]],
    ["BME416", "Gestión de Operaciones y Procesos Hospitalarios", 7, 6, ["BME325"]],
    ["BME417", "Práctica I", 7, 10, ["BME311", "BME313", "BME314"]],
    ["BME421", "Equipos Médicos II", 8, 6, ["BME314", "BME311", "BME312"]],
    ["BME422", "Laboratorio de Sistemas Embebidos", 8, 4, ["FIS311", "BME321", "BME322"]],
    ["BME423", "Procesamiento Digital de Imágenes Médicas", 8, 4, ["BME413"]],
    ["BME424", "Sistemas de Información para Salud", 8, 5, ["BME416", "BME414"]],
    ["BME425", "Ingeniería Clínica y Evaluación de Tecnologías Sanitarias", 8, 5, ["BME325"]],
    ["BME426", "Taller de Integración", 8, 6, ["BME323"]],
    ["BME511", "Equipos Médicos III", 9, 6, ["BME314", "BME311", "BME312"]],
    ["BME512", "Electivo I", 9, 4, ["BME323"]],
    ["BME513", "Inteligencia Artificial para Salud", 9, 5, ["BME313"]],
    ["BME514", "Gestión de Calidad y Tecnovigilancia", 9, 5, ["BME326", "BME221"]],
    ["BME515", "Ingeniería Clínica Aplicada y Lab. de Mantenimiento", 9, 6, ["BME415", "BME425"]],
    ["BME516", "Formulación y Evaluación de Proyectos", 9, 4, ["BME325"]],
    ["BME521", "Equipos Médicos IV", 10, 6, ["BME314", "BME323", "BME424"]],
    ["BME522", "Diseño y Desarrollo de Soluciones Biomédicas", 10, 6, ["BME422", "BME412"]],
    ["BME523", "E-Salud y Telemedicina", 10, 4, ["BME424"]],
    ["BME524", "Electivo II", 10, 4, ["BME416"]],
    ["BME525", "Electivo III", 10, 4, ["BME323"]],
    ["BME526", "Estudios de Preinversión Hospitalaria", 10, 6, ["BME425", "BME411", "BME516"]],
    ["BME611", "Trabajo de Título", 11, 30, ["BME424", "BME423", "BME522", "BME526", "BME515", "BME426"]],
    ["BME612", "Práctica II (9 semanas)", 12, 15, ["BME416", "BME417", "BME515", "BME421", "BME424"]]
  ].map(([c, n, s, cr, req]) => ({ c, n, s, cr, req }));
  const porCodigo = {};
  MALLA.forEach(r => porCodigo[r.c] = r);
  const PRIMER_ANO = MALLA.filter(r => r.s <= 2).map(r => r.c);

  // ---------- Registros: uno por ramo (código de la malla, o "R-<id>" para un ramo del horario sin vincular) ----------
  // { estado: ''|'cursando'|'aprobado'|'reprobado', per: '2026-2', nota: nota final escrita a mano,
  //   evals: [{ id, n, p, nota, f (fecha), ev (evento del calendario) }], ex: % del examen, exN: nota del examen,
  //   req: requisitos editados, n: nombre (ramos fuera de la malla), t }
  const CLAVE = "miDiario.uni";
  const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  let reg = leer(CLAVE, {});
  const guardarLS = () => { try { localStorage.setItem(CLAVE, JSON.stringify(reg)); } catch (e) {} };
  const ahoraT = (p) => Math.max(Date.now(), ((p && p.t) || 0) + 1);

  // primer año aprobado (con fecha antigua: si en Google hay algo más nuevo, gana eso)
  if (!localStorage.getItem("miDiario.uni.semilla")) {
    PRIMER_ANO.forEach(c => { if (!reg[c]) reg[c] = { estado: "aprobado", t: 1 }; });
    guardarLS();
    try { localStorage.setItem("miDiario.uni.semilla", "1"); } catch (e) {}
  }

  const registro = (k) => (reg[k] && !reg[k].borrado ? reg[k] : {});
  function guardar(k, cambios) {
    const prev = reg[k] && !reg[k].borrado ? reg[k] : {};
    reg[k] = Object.assign({}, prev, cambios, { t: ahoraT(reg[k]) });
    guardarLS();
    programarSync();
    return reg[k];
  }

  let tSync = null, enCurso = null;
  function programarSync(ms) { if (!Nube.activa()) return; clearTimeout(tSync); tSync = setTimeout(sincronizar, ms == null ? 1500 : ms); }
  async function sincronizar() {
    if (!Nube.activa() || !Nube.claveGuardada()) return false;
    if (enCurso) return enCurso;
    clearTimeout(tSync);
    enCurso = (async () => {
      const enviados = JSON.stringify(reg);
      const r = await Nube.llamar("universidad.sincronizar", { registros: reg });
      const fusion = Object.assign({}, r.registros || {});
      Object.keys(reg).forEach(k => { if (!fusion[k] || (reg[k].t || 0) > (fusion[k].t || 0)) fusion[k] = reg[k]; });
      reg = fusion;
      guardarLS();
      if (JSON.stringify(reg) !== enviados) programarSync();
      return true;
    })();
    try { return await enCurso; } finally { enCurso = null; }
  }

  // ---------- Notas (escala 1,0 a 7,0; se aprueba y se exime con 4,0, redondeando a una décima) ----------
  const r1 = (x) => Math.round(x * 10 + 1e-9) / 10;
  const subir1 = (x) => Math.ceil(x * 10 - 1e-9) / 10;
  const MINIMA = 3.95;   // 3,95 se redondea a 4,0
  const fmt = (x) => (x == null || isNaN(x) ? "—" : (Math.round(x * 10) / 10).toFixed(1).replace(".", ","));
  // lee una nota escrita como 66, 6,6 o 6.6 (siempre 6,6). Devuelve null si no es una nota entre 1,0 y 7,0
  function leerNota(v) {
    const t = String(v == null ? "" : v).trim().replace(",", ".");
    if (!t) return null;
    let n = Number(t);
    if (!isFinite(n)) return null;
    if (!t.includes(".") && n >= 10 && n <= 70) n = n / 10;
    if (n < 1 || n > 7) return null;
    return Math.round(n * 10) / 10;
  }
  const numero = (v) => { if (v === "" || v == null) return null; const n = Number(String(v).replace(",", ".")); return isFinite(n) ? n : null; };

  // Estado de las notas de un ramo: promedio actual, si te eximes y qué nota te falta
  function calcular(rec) {
    const evals = (rec.evals || []).filter(e => !e.borrado);
    const conNota = evals.filter(e => numero(e.nota) != null);
    const P = evals.reduce((a, e) => a + (Number(e.p) || 0), 0);
    const Pg = conNota.reduce((a, e) => a + (Number(e.p) || 0), 0);
    const S = conNota.reduce((a, e) => a + (Number(e.p) || 0) * numero(e.nota), 0);
    const out = { P, Pg, evals, conNota, prom: Pg > 0 ? S / Pg : null, final: null, fase: "", falta: null, avisoPct: P > 0 && Math.abs(P - 100) > 0.01 };
    const exPct = rec.ex == null || rec.ex === "" ? 30 : Number(rec.ex);
    const e = Math.max(0, Math.min(100, exPct)) / 100;
    if (!evals.length) {
      const n = numero(rec.nota);
      if (n != null) { out.final = r1(n); out.fase = out.final >= 4 ? "aprobado" : "reprobado"; }
      else out.fase = "sin-notas";
      return out;
    }
    if (P <= 0) { out.fase = "sin-porcentajes"; return out; }
    if (conNota.length < evals.length) {
      // faltan evaluaciones: qué nota necesitas (la misma en todas las que faltan) para llegar a 4,0
      const R = P - Pg;
      const x = (MINIMA * P - S) / R;
      out.fase = "en-curso";
      out.falta = x <= 1 ? 1 : subir1(x);
      out.imposible = out.falta > 7;
      out.estimada = out.prom != null ? r1(out.prom) : null;
      return out;
    }
    const pres = r1(S / P);
    out.pres = pres;
    if (pres >= 4) { out.final = pres; out.fase = "eximido"; return out; }
    // va a examen
    const exN = numero(rec.exN);
    out.exPct = Math.round(e * 100);
    if (exN != null && e > 0) {
      out.final = r1(pres * (1 - e) + exN * e);
      out.fase = out.final >= 4 ? "aprobado-examen" : "reprobado";
      return out;
    }
    out.fase = "examen";
    const x = e > 0 ? (MINIMA - pres * (1 - e)) / e : Infinity;
    out.falta = x <= 1 ? 1 : subir1(x);
    out.imposible = out.falta > 7;
    return out;
  }

  // nota final del ramo (si ya está), para promedios y la malla
  function notaFinal(k) { const c = calcular(registro(k)); return c.final; }

  // ---------- Estados en la malla ----------
  const requisitos = (c) => { const r = registro(c); return Array.isArray(r.req) ? r.req : (porCodigo[c] ? porCodigo[c].req : []); };
  function aprobado(c) {
    const r = registro(c);
    if (r.estado === "aprobado") return true;
    if (r.estado === "reprobado" || r.estado === "cursando") { const f = notaFinal(c); return f != null && f >= 4 && r.estado !== "reprobado"; }
    const f = notaFinal(c);
    return f != null && f >= 4;
  }
  function estadoMalla(c, cursandoExtra) {
    const r = registro(c);
    if (aprobado(c)) return "aprobado";
    if (r.estado === "cursando" || (cursandoExtra && cursandoExtra.has(c))) return "cursando";
    if (r.estado === "reprobado") return requisitos(c).every(aprobado) ? "reprobado" : "bloqueado";
    return requisitos(c).every(aprobado) ? "disponible" : "bloqueado";
  }
  const abre = (c) => MALLA.filter(r => requisitos(r.c).includes(c)).map(r => r.c);

  // ---------- Periodo y promedios ----------
  function periodoDe(fecha) { const d = fecha ? new Date(fecha) : new Date(); return d.getFullYear() + "-" + (d.getMonth() < 6 ? "1" : "2"); }
  function periodoActual() {
    const h = leer("miDiario.horario", {});
    const ini = h.semestre && h.semestre.inicio;
    return ini ? periodoDe(ini + "T12:00:00") : periodoDe();
  }
  // créditos de un ramo (los que no están en la malla cuentan como 5)
  const creditos = (k) => (porCodigo[k] ? porCodigo[k].cr : Number(registro(k).cr) || 5);
  // promedio de las notas finales (aprobados y reprobados)
  function promedios() {
    const finales = [];
    Object.keys(reg).forEach(k => {
      const r = registro(k);
      if (!Object.keys(r).length) return;
      const f = notaFinal(k);
      if (f != null) finales.push({ k, f, per: r.per || "", cr: creditos(k) });
    });
    // ponderado por créditos, como en la app de la universidad
    const prom = (l) => { const c = l.reduce((a, x) => a + x.cr, 0); return c ? l.reduce((a, x) => a + x.f * x.cr, 0) / c : null; };
    const porPer = {};
    finales.forEach(x => (porPer[x.per] = porPer[x.per] || []).push(x));
    return { global: prom(finales), n: finales.length, porPeriodo: Object.fromEntries(Object.entries(porPer).map(([p, l]) => [p, { prom: prom(l), n: l.length }])) };
  }
  function avanceMalla() {
    const total = MALLA.reduce((a, r) => a + r.cr, 0);
    const ap = MALLA.filter(r => aprobado(r.c));
    return { ramos: ap.length, totalRamos: MALLA.length, cr: ap.reduce((a, r) => a + r.cr, 0), totalCr: total };
  }

  // ---------- Ramos del horario (Calendario) ----------
  const horario = () => leer("miDiario.horario", { ramos: {}, bloques: {} });
  const claveRamo = (idRamo, ramo) => (ramo && ramo.cod) ? ramo.cod : "R-" + idRamo;
  function ramosDelHorario() {
    const h = horario();
    return Object.entries(h.ramos || {}).filter(([, r]) => r && !r.borrado).map(([id, r]) => ({ id, r, k: claveRamo(id, r) }));
  }
  function nombre(k) {
    if (porCodigo[k]) return porCodigo[k].n;
    const r = registro(k);
    if (r.n) return r.n;
    const h = horario().ramos || {};
    const hr = h[k.replace(/^R-/, "")];
    return hr ? hr.n : k;
  }

  // Una evaluación del calendario queda en las notas de su ramo (nombre, fecha y nota)
  function vincularEvento(ev) {
    if (!ev || !ev.tipo || !ev.ramo) return;
    const hr = (horario().ramos || {})[ev.ramo];
    if (!hr || hr.borrado) return;
    const k = claveRamo(ev.ramo, hr);
    const r = registro(k);
    const evals = (r.evals || []).slice();
    const clave = ev.cal + "|" + ev.id;
    const i = evals.findIndex(x => x.ev === clave);
    const datos = { n: ev.ti || "Evaluación", f: new Date(ev.ini).toISOString().slice(0, 10), ev: clave };
    if (ev.nota) datos.nota = String(ev.nota);
    if (i >= 0) {
      const v = evals[i];
      if (v.n === datos.n && v.f === datos.f && (datos.nota == null || String(v.nota) === datos.nota)) return;
      evals[i] = Object.assign({}, v, datos);
    } else evals.push(Object.assign({ id: "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), p: "" }, datos));
    const cambios = { evals };
    if (!r.estado) { cambios.estado = "cursando"; cambios.per = r.per || periodoActual(); }
    if (!porCodigo[k] && !r.n) cambios.n = hr.n;
    guardar(k, cambios);
  }
  function desvincularEvento(clave) {
    Object.keys(reg).forEach(k => {
      const r = registro(k);
      if (!(r.evals || []).some(x => x.ev === clave)) return;
      // si ya tenía nota se conserva (sin el evento); si no, se quita
      const evals = r.evals.map(x => x.ev === clave ? (numero(x.nota) != null ? Object.assign({}, x, { ev: "" }) : null) : x).filter(Boolean);
      guardar(k, { evals });
    });
  }
  // nota de una evaluación del calendario (aunque se haya puesto en Universidad)
  function notaDeEvento(clave) {
    for (const k of Object.keys(reg)) {
      const v = (registro(k).evals || []).find(x => x.ev === clave);
      if (v && numero(v.nota) != null) return v.nota;
    }
    return null;
  }

  return {
    MALLA, porCodigo, leerNota, creditos, registro, guardar, sincronizar, programarSync, get todos() { return reg; },
    calcular, notaFinal, requisitos, aprobado, estadoMalla, abre, periodoActual, promedios, avanceMalla,
    ramosDelHorario, claveRamo, nombre, vincularEvento, desvincularEvento, notaDeEvento, fmt, numero, r1
  };
})();
