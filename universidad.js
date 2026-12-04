// ===== Mi Diario — Universidad (beta) =====
const $ = (id) => document.getElementById(id);
try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

const PALETA = ["#92a1c3", "#f3a0ad", "#cca1c9", "#bed1e3", "#bfdccf", "#ffd3dd"];
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_C = ["D", "L", "M", "X", "J", "V", "S"];
const MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const fmt = Uni.fmt, num = Uni.numero;
let tAviso;
function aviso(t, ms) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("show"), ms || 2400); }

// ---------- Fechas ----------
const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const sumarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const lunesDe = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const mismoDia = (a, b) => a.toDateString() === b.toDateString();
const deIso = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const hhmm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
const aMin = (s) => { const m = String(s || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : 0; };
const fechaCorta = (d) => d.getDate() + " " + MESES_C[d.getMonth()];
function enDias(d) {
  const n = Math.round((new Date(d).setHours(0, 0, 0, 0) - hoy0()) / 864e5);
  return n === 0 ? "hoy" : n === 1 ? "mañana" : "en " + n + " días";
}

// ---------- Horario y evaluaciones del calendario ----------
const horario = () => leer("miDiario.horario", { ramos: {}, bloques: {}, semestre: null });
function enSemestre(d) {
  const s = horario().semestre;
  if (!s || !s.inicio || !s.fin) return true;
  const a = deIso(s.inicio), b = deIso(s.fin);
  return (!a || d >= a) && (!b || d <= b);
}
function clasesDel(d) {
  const h = horario();
  if (!enSemestre(d)) return [];
  return Object.entries(h.bloques || {}).filter(([, b]) => b && !b.borrado && b.dia === d.getDay() && h.ramos[b.ramo] && !h.ramos[b.ramo].borrado)
    .map(([id, b]) => ({ id, b, r: h.ramos[b.ramo] })).sort((x, y) => aMin(x.b.ini) - aMin(y.b.ini));
}
// evaluaciones: las del calendario (Evaluación) que ya conoce el celular
let evaluaciones = leer("miDiario.uni.evals", []);
function juntarEvaluaciones() {
  const delCal = leer("miDiario.cal.eventos", []).filter(e => e.tipo);
  const mapa = {};
  evaluaciones.concat(delCal).forEach(e => { mapa[e.cal + "|" + e.id + "|" + e.ini] = e; });
  evaluaciones = Object.values(mapa).filter(e => e.fin > Date.now() - 400 * 864e5).sort((a, b) => a.ini - b.ini);
}
function ramoDeEvento(e) { const h = horario(); return e.ramo && h.ramos[e.ramo] && !h.ramos[e.ramo].borrado ? h.ramos[e.ramo] : null; }

// ==========================================================
//  NAVEGACIÓN
// ==========================================================
let vista = "inicio", ramoAbierto = null, diaSel = hoy0(), anoSel = null;
function ruta() {
  const h = location.hash.slice(1);
  if (h.startsWith("ramo=")) { vista = "ramo"; ramoAbierto = decodeURIComponent(h.slice(5)); }
  else vista = ["malla", "notas", "horario"].includes(h) ? h : "inicio";
  pintar();
}
window.addEventListener("hashchange", ruta);
document.querySelectorAll(".tabbar button").forEach(b => b.addEventListener("click", () => {
  location.hash = b.dataset.v === "inicio" ? "" : b.dataset.v;
  if (b.dataset.v === "inicio") ruta();
}));
function pintar() {
  ["inicio", "malla", "notas", "ramo", "horario"].forEach(v => $("v-" + v).hidden = v !== vista);
  document.querySelectorAll(".tabbar button").forEach(b => b.classList.toggle("activo", b.dataset.v === vista || (vista === "ramo" && b.dataset.v === "notas")));
  $("titulo").textContent = { inicio: "Universidad", malla: "Malla", notas: "Notas", ramo: "Notas", horario: "Horario" }[vista];
  window.scrollTo(0, 0);
  if (vista === "inicio") pintarInicio();
  else if (vista === "malla") pintarMalla();
  else if (vista === "notas") pintarNotas();
  else if (vista === "ramo") pintarRamo();
  else pintarHorario();
}

// ==========================================================
//  INICIO
// ==========================================================
function itemClase(c) {
  const sala = c.b.sala || c.r.sala;
  return `<div class="item"><span class="hora">${c.b.ini}<br>${c.b.fin}</span><span class="barra" style="background:${PALETA[c.r.c || 0]}"></span>` +
    `<span><b>${esc(c.r.n)}</b><small>${esc([sala && "Sala " + sala, c.r.prof].filter(Boolean).join(" · ") || "Clase")}</small></span></div>`;
}
function itemEval(e, conDia) {
  const r = ramoDeEvento(e), d = new Date(e.ini);
  const nota = Uni.notaDeEvento(e.cal + "|" + e.id) || e.nota;
  return `<div class="item eval"><span class="hora">${conDia ? fechaCorta(d) + "<br>" : ""}${e.todo ? "" : hhmm(d)}</span><span class="barra" style="background:${r ? PALETA[r.c || 0] : "#f3a0ad"}"></span>` +
    `<span><b>📝 ${esc(e.ti || "Evaluación")}</b><small>${esc([r && r.n, nota ? "" : enDias(d)].filter(Boolean).join(" · "))}</small></span>` +
    (nota ? `<span class="dcha">${fmt(num(nota))}</span>` : "") + "</div>";
}
function pintarInicio() {
  juntarEvaluaciones();
  const h = horario(), per = Uni.periodoActual();
  let sub = "Semestre " + per;
  const ini = h.semestre && deIso(h.semestre.inicio);
  if (ini && hoy0() >= ini && enSemestre(hoy0())) sub += " · semana " + (Math.floor((lunesDe(hoy0()) - lunesDe(ini)) / (7 * 864e5)) + 1);
  else if (ini && hoy0() < ini) sub += " · empieza el " + fechaCorta(ini);
  $("ini-semestre").textContent = sub;
  // semana
  const lunes = lunesDe(diaSel), sem = $("semana");
  sem.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const d = sumarDias(lunes, i);
    const b = document.createElement("button");
    b.className = (mismoDia(d, hoy0()) ? "hoy " : "") + (mismoDia(d, diaSel) ? "sel" : "");
    const puntos = clasesDel(d).slice(0, 4).map(c => `<i style="background:${PALETA[c.r.c || 0]}"></i>`).join("") +
      (evaluaciones.some(e => mismoDia(new Date(e.ini), d)) ? '<i style="background:#e0798f"></i>' : "");
    b.innerHTML = `<small>${DIAS_C[d.getDay()]}</small><b>${d.getDate()}</b><span class="puntos">${puntos}</span>`;
    b.addEventListener("click", () => { diaSel = d; pintarInicio(); });
    sem.appendChild(b);
  }
  // tarjetas
  const prox = evaluaciones.filter(e => e.fin >= Date.now() && e.ini <= Date.now() + 30 * 864e5);
  $("t-ex-n").textContent = prox.length;
  $("t-ex-s").textContent = prox[0] ? ((ramoDeEvento(prox[0]) || {}).n || prox[0].ti) + " · " + enDias(new Date(prox[0].ini)) : "Ninguna en 30 días";
  const clases = clasesDel(diaSel);
  $("t-cl-l").textContent = mismoDia(diaSel, hoy0()) ? "Clases de hoy" : "Clases del " + DIAS[diaSel.getDay()].toLowerCase();
  $("t-cl-n").textContent = clases.length;
  const p = Uni.promedios();
  $("t-pr-n").textContent = (p.global == null ? "—" : fmt2(p.global));
  $("t-pr-s").textContent = p.n ? p.n + (p.n === 1 ? " ramo con nota" : " ramos con nota") : "Pon tus notas en Malla";
  const av = Uni.avanceMalla();
  $("t-ma-n").textContent = Math.round(av.cr / av.totalCr * 100) + "%";
  $("t-ma-b").style.width = (av.cr / av.totalCr * 100) + "%";
  // día elegido
  $("dia-tit").textContent = mismoDia(diaSel, hoy0()) ? "Hoy" : DIAS[diaSel.getDay()] + " " + diaSel.getDate();
  const delDia = evaluaciones.filter(e => mismoDia(new Date(e.ini), diaSel));
  $("lista-dia").innerHTML = clases.map(itemClase).join("") + delDia.map(e => itemEval(e, false)).join("") ||
    `<p class="vacio">${Object.keys(h.bloques || {}).length ? "No hay clases este día" : "Todavía no tienes horario. Ármalo en Calendario › Horario."}</p>`;
  const siguientes = prox.filter(e => !mismoDia(new Date(e.ini), diaSel)).slice(0, 6);
  $("prox-tit").hidden = !siguientes.length;
  $("lista-prox").innerHTML = siguientes.map(e => itemEval(e, true)).join("");
}
$("t-examenes").addEventListener("click", () => { location.href = "calendario.html"; });
$("t-clases").addEventListener("click", () => { location.hash = "horario"; });
$("t-promedio").addEventListener("click", () => { location.hash = "notas"; });
$("t-malla").addEventListener("click", () => { location.hash = "malla"; });

// ==========================================================
//  MALLA
// ==========================================================
function cursandoSet() { return new Set(Uni.ramosDelHorario().map(x => x.k)); }
function pintarMalla() {
  const av = Uni.avanceMalla();
  $("ma-resumen").textContent = `${av.ramos} de ${av.totalRamos} ramos · ${av.cr} de ${av.totalCr} créditos`;
  $("ma-barra").style.width = (av.cr / av.totalCr * 100) + "%";
  const cur = cursandoSet();
  const anoDe = (s) => Math.ceil(Math.min(s, 11) / 2);
  if (anoSel == null) {
    const pend = Uni.MALLA.find(r => !Uni.aprobado(r.c));
    anoSel = pend ? anoDe(pend.s) : 6;
  }
  const anos = $("anos");
  anos.innerHTML = "";
  for (let a = 1; a <= 6; a++) {
    const b = document.createElement("button");
    const todos = Uni.MALLA.filter(r => anoDe(r.s) === a);
    b.textContent = a + "° año" + (todos.every(r => Uni.aprobado(r.c)) ? " ✓" : "");
    b.className = a === anoSel ? "activo" : "";
    b.addEventListener("click", () => { anoSel = a; pintarMalla(); });
    anos.appendChild(b);
  }
  const cols = anoSel === 6 ? [11, 12] : [anoSel * 2 - 1, anoSel * 2];
  $("malla-ano").innerHTML = "";
  cols.forEach(s => {
    const col = document.createElement("div");
    col.innerHTML = `<p class="sem-tit">${s === 12 ? "Materias anuales" : "Semestre " + s}</p>`;
    Uni.MALLA.filter(r => r.s === s).forEach(r => {
      const est = Uni.estadoMalla(r.c, cur);
      const f = Uni.notaFinal(r.c);
      let det = r.cr + " créditos";
      if (est === "aprobado") det = "✓ Aprobado" + (f != null ? " · " + fmt(f) : "");
      else if (est === "cursando") det = "Cursando";
      else if (est === "reprobado") det = "Reprobado" + (f != null ? " · " + fmt(f) : "");
      else if (est === "bloqueado") det = "Falta: " + Uni.requisitos(r.c).filter(c => !Uni.aprobado(c)).join(", ");
      const b = document.createElement("button");
      b.className = "ramo " + est;
      b.innerHTML = `<span class="cod">${r.c}</span><b>${esc(r.n)}</b><small>${esc(det)}</small>`;
      b.addEventListener("click", () => abrirHojaRamo(r.c));
      col.appendChild(b);
    });
    $("malla-ano").appendChild(col);
  });
}
// deslizar para cambiar de año
(() => {
  let x0 = null, y0 = 0;
  const z = $("v-malla");
  z.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  z.addEventListener("touchend", e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) { anoSel = Math.max(1, Math.min(6, anoSel + (dx < 0 ? 1 : -1))); pintarMalla(); }
  }, { passive: true });
})();

// ---------- Hoja de un ramo de la malla ----------
let hojaCod = null;
function abrirHojaRamo(c) {
  hojaCod = c;
  pintarHojaRamo();
  $("velo").hidden = false;
  $("hoja-ramo").hidden = false;
}
function pintarHojaRamo() {
  const c = hojaCod, m = Uni.porCodigo[c], rec = Uni.registro(c);
  const est = Uni.estadoMalla(c, cursandoSet());
  $("hr-tit").textContent = c + " · " + m.n;
  $("hr-info").textContent = (m.s === 12 ? "Materia anual" : "Semestre " + m.s) + " · " + m.cr + " créditos · " +
    { aprobado: "Aprobado", cursando: "Cursando", disponible: "Disponible", bloqueado: "Bloqueado", reprobado: "Reprobado" }[est];
  document.querySelectorAll("#hr-estado button").forEach(b => b.classList.toggle("activo", b.dataset.e === (rec.estado || "")));
  $("hr-fila-per").hidden = !rec.estado;
  if (document.activeElement !== $("hr-per")) $("hr-per").value = rec.per || "";
  const conEvals = (rec.evals || []).some(e => !e.borrado);
  $("hr-lbl-nota").hidden = conEvals;
  if (document.activeElement !== $("hr-nota")) $("hr-nota").value = rec.nota != null && rec.nota !== "" ? fmt(num(rec.nota)) : "";
  const fila = (x) => { const ok = Uni.aprobado(x); const n = Uni.porCodigo[x] ? Uni.porCodigo[x].n : x; return `<div><span class="${ok ? "ok" : "no"}">${ok ? "✓" : "○"}</span><span>${x} ${esc(n)}</span></div>`; };
  const req = Uni.requisitos(c);
  $("hr-req").innerHTML = req.length ? req.map(fila).join("") : '<div><small>Sin requisitos</small></div>';
  const abre = Uni.abre(c);
  $("hr-abre").innerHTML = abre.length ? abre.map(x => `<div><span class="no">›</span><span>${x} ${esc(Uni.porCodigo[x].n)}</span></div>`).join("") : '<div><small>Ningún ramo depende de este</small></div>';
}
function cerrarHoja() { $("velo").hidden = true; $("hoja-ramo").hidden = true; hojaCod = null; if (vista === "malla") pintarMalla(); }
$("velo").addEventListener("click", cerrarHoja);
$("hr-listo").addEventListener("click", cerrarHoja);
$("hr-notas").addEventListener("click", () => { const c = hojaCod; cerrarHoja(); location.hash = "ramo=" + encodeURIComponent(c); });
document.querySelectorAll("#hr-estado button").forEach(b => b.addEventListener("click", () => {
  const rec = Uni.registro(hojaCod);
  const cambios = { estado: b.dataset.e };
  if (b.dataset.e && !rec.per) cambios.per = b.dataset.e === "cursando" ? Uni.periodoActual() : "";
  Uni.guardar(hojaCod, cambios);
  marcarPendiente();
  pintarHojaRamo();
}));
$("hr-per").addEventListener("change", () => { Uni.guardar(hojaCod, { per: $("hr-per").value.trim() }); marcarPendiente(); });
$("hr-nota").addEventListener("change", () => {
  const v = $("hr-nota").value.trim();
  const n = Uni.leerNota(v);
  if (v && n == null) { aviso("La nota debe ser entre 1,0 y 7,0"); return; }
  const cambios = { nota: v ? String(n) : "" };
  const rec = Uni.registro(hojaCod);
  if (n != null && (!rec.estado || rec.estado === "cursando")) cambios.estado = n >= 3.95 ? "aprobado" : "reprobado";
  Uni.guardar(hojaCod, cambios);
  marcarPendiente();
  pintarHojaRamo();
});
$("hr-editar-req").addEventListener("click", () => {
  const actual = Uni.requisitos(hojaCod).join(", ");
  const r = prompt("Códigos de los requisitos, separados por coma:", actual);
  if (r == null) return;
  const lista = r.toUpperCase().split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  const malos = lista.filter(x => !Uni.porCodigo[x]);
  if (malos.length) { aviso("No encontré en la malla: " + malos.join(", "), 3500); return; }
  Uni.guardar(hojaCod, { req: [...new Set(lista)] });
  marcarPendiente();
  pintarHojaRamo();
});

// ==========================================================
//  NOTAS
// ==========================================================
const fmt2 = (x) => (Math.round(x * 100) / 100).toFixed(2).replace(".", ",").replace(/0$/, "");
function chipEstado(c, rec) {
  if (c.fase === "sin-notas" && rec && rec.estado === "aprobado") return '<span class="estado-chip ok">Aprobado · falta la nota</span>';
  if (c.fase === "sin-notas" && rec && rec.estado === "reprobado") return '<span class="estado-chip alerta">Reprobado · falta la nota</span>';
  switch (c.fase) {
    case "eximido": return `<span class="estado-chip ok">Eximida · ${fmt(c.final)}</span>`;
    case "aprobado": case "aprobado-examen": return `<span class="estado-chip ok">Aprobado · ${fmt(c.final)}</span>`;
    case "reprobado": return `<span class="estado-chip alerta">Reprobado · ${fmt(c.final)}</span>`;
    case "examen": return `<span class="estado-chip alerta">A examen · necesitas ${fmt(c.falta)}</span>`;
    case "en-curso":
      if (c.imposible) return '<span class="estado-chip alerta">Vas a examen</span>';
      if (c.falta <= 1) return '<span class="estado-chip ok">Ya te eximes</span>';
      return `<span class="estado-chip neutro">Te falta ${fmt(c.falta)} para eximirte</span>`;
    case "sin-porcentajes": return '<span class="estado-chip neutro">Falta poner porcentajes</span>';
    default: return '<span class="estado-chip neutro">Sin notas</span>';
  }
}
function filaRamo(k, color, extra) {
  const rec = Uni.registro(k), c = Uni.calcular(rec);
  const der = c.final != null ? fmt(c.final) : c.prom != null ? fmt(c.prom) : "—";
  return `<button class="item" data-k="${esc(k)}"><span class="barra" style="background:${color}"></span>` +
    `<span><b>${esc(Uni.nombre(k))}</b>${extra || ""}${chipEstado(c, rec)}</span><span class="dcha">${der}<small>${c.final != null ? "final" : c.prom != null ? "actual" : ""}</small></span></button>`;
}
function pintarNotas() {
  const p = Uni.promedios();
  $("pg-n").textContent = (p.global == null ? "—" : fmt2(p.global));
  $("pg-s").textContent = p.n ? "Ponderado por créditos · " + p.n + (p.n === 1 ? " ramo" : " ramos") : "Pon tus notas finales en la Malla o aquí";
  $("pg-periodos").innerHTML = Object.entries(p.porPeriodo).filter(([per]) => per).sort((a, b) => b[0].localeCompare(a[0]))
    .map(([per, x]) => `<span>${esc(per)} · ${fmt(x.prom)}</span>`).join("");
  // este semestre: ramos del horario y los marcados «cursando»
  const del = Uni.ramosDelHorario();
  const claves = new Set(del.map(x => x.k));
  Object.keys(Uni.todos).forEach(k => { const r = Uni.registro(k); if (r.estado === "cursando") claves.add(k); });
  const colorDe = (k) => { const x = del.find(y => y.k === k); return x ? PALETA[x.r.c || 0] : "#cca1c9"; };
  $("lista-actual").innerHTML = [...claves].map(k => filaRamo(k, colorDe(k))).join("") ||
    '<p class="vacio">No tienes ramos este semestre. Agrégalos en Calendario › Horario (y elige su ramo de la malla), o márcalos «Cursando» en la Malla.</p>';
  // historial por semestre de la malla (Año 1 · Semestre 1, …), como en la app de la U
  const grupos = {};
  Object.keys(Uni.todos).forEach(k => {
    if (claves.has(k)) return;
    const r = Uni.registro(k);
    if (!Object.keys(r).length || !(r.estado === "aprobado" || r.estado === "reprobado" || Uni.notaFinal(k) != null)) return;
    const m = Uni.porCodigo[k], s = m ? m.s : 99;
    (grupos[s] = grupos[s] || []).push(k);
  });
  const nombreGrupo = (s) => s == 99 ? "Otros ramos" : s == 12 ? "Ramos anuales" : "Año " + Math.ceil(s / 2) + " · Semestre " + (s % 2 ? 1 : 2);
  const orden = (k) => { const i = Uni.MALLA.findIndex(r => r.c === k); return i < 0 ? 999 : i; };
  $("lista-historial").innerHTML = Object.keys(grupos).map(Number).sort((a, b) => a - b).map(s => {
    const ks = grupos[s].sort((a, b) => orden(a) - orden(b) || Uni.nombre(a).localeCompare(Uni.nombre(b), "es"));
    const con = ks.filter(k => Uni.notaFinal(k) != null), cr = con.reduce((a, k) => a + Uni.creditos(k), 0);
    const prom = cr ? con.reduce((a, k) => a + Uni.notaFinal(k) * Uni.creditos(k), 0) / cr : null;
    return `<div class="sem-card"><p class="semc-tit"><b>${nombreGrupo(s)}</b><span>${prom != null ? "Promedio " + fmt2(prom) : ""}</span></p>` +
      ks.map(k => {
        const f = Uni.notaFinal(k), r = Uni.registro(k);
        const rep = r.estado === "reprobado" || (f != null && f < 3.95);
        const est = rep ? "Reprobada" : f == null ? "Aprobada · falta la nota" : "Aprobada";
        return `<button class="sem-fila" data-k="${esc(k)}"><span class="tx"><b>${Uni.porCodigo[k] ? esc(k) + " " : ""}${esc(Uni.nombre(k))}</b><small>${est}</small></span>` +
          `<span class="flecha">›</span><span class="nota-chip${rep ? " mala" : ""}${f == null ? " vacia" : ""}">${f != null ? fmt(f) : "—"}</span></button>`;
      }).join("") + "</div>";
  }).join("") || '<p class="vacio">Aquí van quedando tus ramos aprobados con su nota.</p>';
  document.querySelectorAll("#v-notas [data-k]").forEach(b => b.addEventListener("click", () => { location.hash = "ramo=" + encodeURIComponent(b.dataset.k); }));
}

// ---------- Detalle de un ramo ----------
function pintarRamo() {
  const k = ramoAbierto, rec = Uni.registro(k);
  $("ramo-nombre").textContent = Uni.nombre(k);
  const hr = Uni.ramosDelHorario().find(x => x.k === k);
  const m = Uni.porCodigo[k];
  $("ramo-info").textContent = [m && k, hr && hr.r.prof, hr && (hr.r.sala && "Sala " + hr.r.sala), rec.per && "Semestre " + rec.per].filter(Boolean).join(" · ");
  const evals = (rec.evals || []).filter(e => !e.borrado);
  const cont = $("ramo-evals");
  cont.innerHTML = evals.length ? '<div class="ev-cab"><span>Evaluación</span><span>%</span><span>Nota</span><span></span></div>' : "";
  evals.forEach(ev => {
    const d = document.createElement("div");
    d.className = "ev" + (num(ev.nota) == null ? " pendiente" : "");
    d.innerHTML = `<input class="ev-n" maxlength="60" aria-label="Nombre"><input class="ev-p" type="text" inputmode="decimal" placeholder="%" aria-label="Porcentaje">` +
      `<input class="ev-nota" type="text" inputmode="decimal" placeholder="—" aria-label="Nota"><button class="quitar" aria-label="Quitar">×</button>` +
      (ev.f ? `<span class="ev-f">${fechaCorta(deIso(ev.f))}${ev.ev ? " · en el calendario" : ""}</span>` : "");
    d.querySelector(".ev-n").value = ev.n || "";
    d.querySelector(".ev-p").value = ev.p === "" || ev.p == null ? "" : String(ev.p).replace(".", ",");
    d.querySelector(".ev-nota").value = num(ev.nota) == null ? "" : fmt(num(ev.nota));
    d.querySelector(".ev-n").addEventListener("change", (e) => cambiarEval(ev.id, { n: e.target.value.trim() || "Evaluación" }));
    d.querySelector(".ev-p").addEventListener("change", (e) => {
      const v = e.target.value.trim(), n = num(v);
      if (v && (n == null || n < 0 || n > 100)) { aviso("El porcentaje va de 0 a 100"); pintarRamo(); return; }
      cambiarEval(ev.id, { p: v ? n : "" });
    });
    d.querySelector(".ev-nota").addEventListener("change", (e) => {
      const v = e.target.value.trim(), n = Uni.leerNota(v);
      if (v && n == null) { aviso("La nota debe ser entre 1,0 y 7,0"); pintarRamo(); return; }
      cambiarEval(ev.id, { nota: v ? String(n) : "" });
    });
    d.querySelector(".quitar").addEventListener("click", () => {
      if (!confirm("¿Quitar «" + (ev.n || "Evaluación") + "»?" + (ev.ev ? " (El evento sigue en tu calendario.)" : ""))) return;
      const r = Uni.registro(k);
      Uni.guardar(k, { evals: (r.evals || []).filter(x => x.id !== ev.id) });
      marcarPendiente();
      pintarRamo();
    });
    cont.appendChild(d);
  });
  const c = Uni.calcular(rec);
  $("ramo-aviso-pct").hidden = !c.avisoPct;
  $("ramo-aviso-pct").textContent = "Los porcentajes suman " + String(Math.round(c.P * 10) / 10).replace(".", ",") + "%. Revisa que sumen 100%.";
  // indicador
  const ind = $("ramo-indicador");
  const faltan = c.evals.filter(e => num(e.nota) == null);
  let cls = "neutro", tit = "", txt = "";
  if (c.fase === "en-curso") {
    if (c.imposible) { cls = "alerta"; tit = "Aunque saques 7,0, no alcanzas a eximirte"; txt = "Irías a examen. Llevas " + fmt(c.prom) + " con el " + Math.round(c.Pg) + "% evaluado."; }
    else if (c.falta <= 1) { cls = "ok"; tit = "¡Ya te eximes!"; txt = "Con cualquier nota en lo que falta llegas a 4,0. Llevas " + fmt(c.prom) + "."; }
    else {
      cls = "ok";
      tit = "Para eximirte necesitas un " + fmt(c.falta) + (faltan.length === 1 ? " en «" + (faltan[0].n || "la última") + "»" : " en cada una de las " + faltan.length + " evaluaciones que faltan");
      txt = c.prom != null ? "Llevas " + fmt(c.prom) + " con el " + Math.round(c.Pg) + "% evaluado." : "Todavía no tienes notas en este ramo.";
    }
  } else if (c.fase === "eximido") { cls = "ok"; tit = "Te eximiste con " + fmt(c.final); txt = "Nota final del ramo."; }
  else if (c.fase === "examen") { cls = "alerta"; tit = c.imposible ? "Con el examen no alcanzas el 4,0" : "Para aprobar necesitas un " + fmt(c.falta) + " en el examen"; txt = "Tu nota de presentación es " + fmt(c.pres) + " y el examen vale " + c.exPct + "%."; }
  else if (c.fase === "aprobado-examen") { cls = "ok"; tit = "Aprobaste con " + fmt(c.final); txt = "Presentación " + fmt(c.pres) + " y examen " + fmt(num(rec.exN)) + "."; }
  else if (c.fase === "aprobado") { cls = "ok"; tit = "Aprobado con " + fmt(c.final); }
  else if (c.fase === "reprobado") { cls = "alerta"; tit = "Nota final " + fmt(c.final); txt = "Por debajo de 4,0."; }
  else if (c.fase === "sin-porcentajes") { tit = "Ponle porcentaje a cada evaluación"; txt = "Así calculo tu promedio y lo que te falta para eximirte."; }
  else { tit = "Agrega tus evaluaciones"; txt = "Con su porcentaje y nota. Las evaluaciones del calendario aparecen aquí solas."; }
  ind.className = "indicador " + cls;
  ind.innerHTML = `<b>${esc(tit)}</b>${txt ? `<span>${esc(txt)}</span>` : ""}`;
  // resumen
  const est = c.fase === "en-curso" && c.prom != null ? fmt(c.prom) : null;
  $("ramo-resumen").innerHTML = evals.length ? (c.final != null
    ? `<div><span class="t-l">Nota final</span><span class="t-n">${fmt(c.final)}</span></div><div><span class="t-l">Presentación</span><span class="t-n">${fmt(c.pres)}</span></div>`
    : `<div><span class="t-l">Promedio actual</span><span class="t-n">${fmt(c.prom)}</span><span class="t-s">sobre lo evaluado</span></div><div><span class="t-l">Si sacas lo mismo</span><span class="t-n">${est || "—"}</span><span class="t-s">nota final estimada</span></div>`) : "";
  // examen y nota manual
  $("ramo-examen").hidden = !evals.length;
  if (document.activeElement !== $("ex-pct")) $("ex-pct").value = rec.ex == null || rec.ex === "" ? 30 : rec.ex;
  $("lbl-ex-nota").hidden = !(c.fase === "examen" || c.fase === "aprobado-examen" || (c.fase === "reprobado" && num(rec.exN) != null));
  if (document.activeElement !== $("ex-nota")) $("ex-nota").value = num(rec.exN) == null ? "" : fmt(num(rec.exN));
  $("ramo-manual").hidden = !!evals.length;
  if (document.activeElement !== $("nota-manual")) $("nota-manual").value = num(rec.nota) == null ? "" : fmt(num(rec.nota));
}
function cambiarEval(id, cambios) {
  const k = ramoAbierto, r = Uni.registro(k);
  Uni.guardar(k, { evals: (r.evals || []).map(x => x.id === id ? Object.assign({}, x, cambios) : x) });
  marcarPendiente();
  pintarRamo();
}
$("ramo-volver").addEventListener("click", () => { location.hash = "notas"; });
$("ramo-agregar").addEventListener("click", () => {
  const k = ramoAbierto, r = Uni.registro(k);
  const evals = (r.evals || []).slice();
  evals.push({ id: "e" + Date.now().toString(36), n: "Evaluación " + (evals.filter(e => !e.borrado).length + 1), p: "", nota: "" });
  const cambios = { evals };
  if (!r.estado) { cambios.estado = "cursando"; cambios.per = Uni.periodoActual(); }
  Uni.guardar(k, cambios);
  marcarPendiente();
  pintarRamo();
  const ins = document.querySelectorAll("#ramo-evals .ev-n");
  if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].select(); }
});
$("ex-pct").addEventListener("change", () => {
  const n = num($("ex-pct").value);
  if (n == null || n < 0 || n > 100) { aviso("El examen vale entre 0 y 100%"); pintarRamo(); return; }
  Uni.guardar(ramoAbierto, { ex: n }); marcarPendiente(); pintarRamo();
});
$("ex-nota").addEventListener("change", () => {
  const v = $("ex-nota").value.trim(), n = Uni.leerNota(v);
  if (v && n == null) { aviso("La nota debe ser entre 1,0 y 7,0"); pintarRamo(); return; }
  Uni.guardar(ramoAbierto, { exN: v ? String(n) : "" }); marcarPendiente(); pintarRamo();
});
$("nota-manual").addEventListener("change", () => {
  const v = $("nota-manual").value.trim(), n = Uni.leerNota(v);
  if (v && n == null) { aviso("La nota debe ser entre 1,0 y 7,0"); pintarRamo(); return; }
  const r = Uni.registro(ramoAbierto);
  const cambios = { nota: v ? String(n) : "" };
  if (n != null && (!r.estado || r.estado === "cursando")) cambios.estado = n >= 3.95 ? "aprobado" : "reprobado";
  Uni.guardar(ramoAbierto, cambios); marcarPendiente(); pintarRamo();
});

// ==========================================================
//  HORARIO
// ==========================================================
function pintarHorario() {
  const hoy = new Date().getDay();
  const partes = [];
  [1, 2, 3, 4, 5, 6].forEach(dia => {
    const h = horario();
    const cl = Object.entries(h.bloques || {}).filter(([, b]) => b && !b.borrado && b.dia === dia && h.ramos[b.ramo] && !h.ramos[b.ramo].borrado)
      .map(([id, b]) => ({ id, b, r: h.ramos[b.ramo] })).sort((x, y) => aMin(x.b.ini) - aMin(y.b.ini));
    if (!cl.length) return;
    partes.push(`<p class="dia-h${dia === hoy ? " hoy" : ""}">${DIAS[dia]}${dia === hoy ? " · hoy" : ""}</p>` + cl.map(itemClase).join(""));
  });
  const s = horario().semestre;
  $("lista-horario").innerHTML = (s && s.inicio && s.fin ? `<p class="u-sub">Semestre del ${fechaCorta(deIso(s.inicio))} al ${fechaCorta(deIso(s.fin))}</p>` : "") +
    (partes.join("") || '<p class="vacio">Todavía no tienes horario.</p>');
}

// ==========================================================
//  SINCRONIZAR
// ==========================================================
function marcarPendiente() { $("estado-sync").className = "estado-sync pendiente"; }
async function traerHorario() {
  // trae cambios del horario hechos en otro aparato (sin pisar lo de este)
  const h = horario();
  const r = await Nube.llamar("horario.sincronizar", { ramos: h.ramos || {}, bloques: h.bloques || {}, semestre: h.semestre || null });
  const mezclar = (l, x) => { const out = Object.assign({}, x); Object.keys(l || {}).forEach(id => { if (!out[id] || (l[id].t || 0) > (out[id].t || 0)) out[id] = l[id]; }); return out; };
  h.ramos = mezclar(h.ramos, r.ramos || {});
  h.bloques = mezclar(h.bloques, r.bloques || {});
  if (r.semestre && (!h.semestre || (r.semestre.t || 0) >= (h.semestre.t || 0))) h.semestre = r.semestre;
  try { localStorage.setItem("miDiario.horario", JSON.stringify(h)); } catch (e) {}
}
async function traerEvaluaciones() {
  const desde = sumarDias(hoy0(), -120).getTime(), hasta = sumarDias(hoy0(), 90).getTime();
  const r = await Nube.llamar("calendario.eventos", { desde, hasta, calendarios: [] });
  const nuevas = (r.eventos || []).filter(e => e.tipo);
  evaluaciones = evaluaciones.filter(e => !(e.ini < hasta && e.fin > desde)).concat(nuevas);
  try { localStorage.setItem("miDiario.uni.evals", JSON.stringify(evaluaciones)); } catch (e) {}
  // las evaluaciones del calendario quedan en las notas de su ramo
  nuevas.forEach(e => { try { Uni.vincularEvento(e); } catch (x) {} });
}
async function actualizar() {
  if (!Nube.activa() || !Nube.claveGuardada()) return;
  const tareas = [Uni.sincronizar(), traerHorario(), traerEvaluaciones()].map(p => p.catch(e => e));
  const res = await Promise.all(tareas);
  const error = res.find(x => x instanceof Error && !x.sinConexion);
  if (error && /desconocida/i.test(error.message)) aviso("Falta actualizar el script de Google", 4000);
  await Uni.sincronizar().catch(() => {});
  $("estado-sync").className = "estado-sync";
  if (!hojaCod && !(document.activeElement && document.activeElement.tagName === "INPUT")) pintar();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) Uni.sincronizar().catch(() => {}); });

ruta();
actualizar();
