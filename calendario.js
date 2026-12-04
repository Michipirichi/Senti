// ===== Mi Diario — Calendario (Google Calendar) y horario de clases =====
const $ = (id) => document.getElementById(id);

// ---------- Sesión ----------
try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DIAS_C = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const PALETA = ["#92a1c3", "#f3a0ad", "#cca1c9", "#bed1e3", "#bfdccf", "#ffd3dd"];
const NOMBRES_COLOR = ["Denim", "Rosa", "Lila", "Polar", "Menta", "Algodón"];
const DIA_MS = 864e5;
const ALTO_HORA = 46;

// ---------- Almacenamiento local ----------
function leer(clave, def) { try { return JSON.parse(localStorage.getItem(clave)) || def; } catch (e) { return def; } }
function guardar(clave, v) { try { localStorage.setItem(clave, JSON.stringify(v)); } catch (e) {} }

// Ajustes de vista: calendarios ocultos y color de cada calendario
let ajustes = leer("miDiario.cal.ajustes", { ocultos: [], colores: {}, verHorario: true });
let calendarios = leer("miDiario.cal.lista", []);
let eventos = leer("miDiario.cal.eventos", []);
// Ramos, horario y semestre (también los usará Universidad)
let horario = leer("miDiario.horario", { ramos: {}, bloques: {}, semestre: null, pendiente: false });

function guardarAjustes() { guardar("miDiario.cal.ajustes", ajustes); }
function guardarEventos() {
  const lim1 = Date.now() - 120 * DIA_MS, lim2 = Date.now() + 200 * DIA_MS;
  guardar("miDiario.cal.eventos", eventos.filter(e => e.fin > lim1 && e.ini < lim2));
}
function guardarHorario() { guardar("miDiario.horario", horario); }

// ---------- Fechas ----------
const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const sumarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const deIso = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const hhmm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
const aMin = (s) => { const m = String(s || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : 0; };
const lunesDe = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const fechaLarga = (d) => DIAS[d.getDay()] + " " + d.getDate() + " de " + MESES[d.getMonth()];
const fechaCorta = (d) => d.getDate() + " " + MESES_C[d.getMonth()];
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const ahoraT = (prev) => Math.max(Date.now(), (prev || 0) + 1);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const notaTexto = (n) => String(n).replace(".", ",");

// ---------- Estado de la vista ----------
let vista = "mes";
let fechaSel = hoy0();      // día elegido (mes) y semana que se muestra
let mesVisto = new Date(fechaSel.getFullYear(), fechaSel.getMonth(), 1);

// ---------- Avisos ----------
let tAviso;
function aviso(texto) {
  const t = $("toast");
  t.textContent = texto;
  t.classList.add("show");
  clearTimeout(tAviso);
  tAviso = setTimeout(() => t.classList.remove("show"), 2200);
}
function estado(texto) { const e = $("estado-cal"); e.textContent = texto || ""; e.hidden = !texto; }

// ---------- Colores ----------
function colorCal(id) {
  if (ajustes.colores[id] != null) return PALETA[ajustes.colores[id]];
  const i = calendarios.findIndex(c => c.id === id);
  const c = calendarios[i];
  if (c && c.principal) return PALETA[1];
  return PALETA[(Math.max(i, 0) + 2) % PALETA.length];
}
const ramosVivos = () => Object.entries(horario.ramos).filter(([, r]) => !r.borrado).sort((a, b) => a[1].n.localeCompare(b[1].n, "es"));
const bloquesVivos = () => Object.entries(horario.bloques).filter(([, b]) => !b.borrado && horario.ramos[b.ramo] && !horario.ramos[b.ramo].borrado);
function colorEvento(e) {
  const r = e.ramo && horario.ramos[e.ramo];
  if (r && !r.borrado && e.tipo) return PALETA[r.c || 0];
  return colorCal(e.cal);
}
const visible = (e) => !ajustes.ocultos.includes(e.cal);
const claveEv = (e) => e.cal + "|" + e.id + "|" + e.ini;

// ---------- Eventos de un día ----------
function eventosDelDia(d) {
  const a = d.getTime(), b = sumarDias(d, 1).getTime();
  return eventos.filter(e => visible(e) && e.ini < b && e.fin > a)
    .sort((x, y) => (y.todo - x.todo) || (x.ini - y.ini));
}

// ==========================================================
//  VISTA MES
// ==========================================================
function pintarMes() {
  $("titulo").textContent = MESES[mesVisto.getMonth()] + " " + mesVisto.getFullYear();
  const inicio = lunesDe(mesVisto);
  const g = $("mes-grilla");
  g.innerHTML = "";
  const hoy = hoy0();
  const semanas = Math.ceil(((mesVisto.getDay() + 6) % 7 + new Date(mesVisto.getFullYear(), mesVisto.getMonth() + 1, 0).getDate()) / 7);
  for (let i = 0; i < semanas * 7; i++) {
    const d = sumarDias(inicio, i);
    const b = document.createElement("button");
    b.className = "dia" + (d.getMonth() !== mesVisto.getMonth() ? " fuera" : "") + (mismoDia(d, hoy) ? " hoy" : "") + (mismoDia(d, fechaSel) ? " sel" : "");
    const evs = eventosDelDia(d);
    const clases = verHorarioEn(d) ? bloquesDelDia(d).length : 0;
    b.innerHTML = '<span class="num">' + d.getDate() + "</span>" +
      '<span class="puntos">' + evs.slice(0, 4).map(e => '<i style="background:' + colorEvento(e) + '"></i>').join("") + "</span>";
    b.setAttribute("aria-label", fechaLarga(d) + (evs.length ? ", " + evs.length + " evento" + (evs.length > 1 ? "s" : "") : "") + (clases ? ", " + clases + " clase" + (clases > 1 ? "s" : "") : ""));
    b.addEventListener("click", () => {
      fechaSel = d;
      if (d.getMonth() !== mesVisto.getMonth()) { mesVisto = new Date(d.getFullYear(), d.getMonth(), 1); cargarVista(); }
      pintar();
    });
    g.appendChild(b);
  }
  pintarDia();
}

function pintarDia() {
  $("dia-titulo").textContent = mismoDia(fechaSel, hoy0()) ? "Hoy · " + fechaLarga(fechaSel) : fechaLarga(fechaSel);
  const cont = $("dia-eventos");
  cont.innerHTML = "";
  const evs = eventosDelDia(fechaSel);
  const clases = verHorarioEn(fechaSel) ? bloquesDelDia(fechaSel) : [];
  const items = evs.map(e => ({ e, orden: e.todo ? -1 : (e.ini - fechaSel.getTime()) / 6e4 }))
    .concat(clases.map(([id, b]) => ({ b, id, orden: aMin(b.ini) })))
    .sort((x, y) => x.orden - y.orden);
  if (!items.length) {
    cont.innerHTML = '<p class="vacio">Nada para este día.</p>';
    return;
  }
  items.forEach(it => {
    const btn = document.createElement("button");
    btn.className = "evento";
    if (it.e) {
      const e = it.e;
      btn.innerHTML = '<span class="barra" style="background:' + colorEvento(e) + '"></span><span>' +
        "<b>" + (e.cumple ? "🎂 " : "") + etiquetaTipo(e) + esc(e.ti || "Sin título") + "</b><small>" + esc(textoHora(e)) +
        (e.lugar ? " · " + esc(e.lugar) : "") + (e.tipo && notaDe(e) ? " · Nota " + esc(notaTexto(notaDe(e))) : "") + "</small></span>";
      btn.addEventListener("click", () => abrirEvento(e));
    } else {
      const b = it.b, r = horario.ramos[b.ramo];
      btn.innerHTML = '<span class="barra" style="background:' + PALETA[r.c || 0] + ';opacity:.6"></span><span>' +
        "<b>" + esc(r.n) + "</b><small>" + b.ini + "–" + b.fin + ((b.sala || r.sala) ? " · Sala " + esc(b.sala || r.sala) : "") + " · Clase</small></span>";
      btn.addEventListener("click", () => abrirBloque(it.id));
    }
    cont.appendChild(btn);
  });
}

function etiquetaTipo(e) {
  if (!e.tipo) return "";
  const r = e.ramo && horario.ramos[e.ramo];
  const color = r && !r.borrado ? PALETA[r.c || 0] : PALETA[1];
  return '<span class="etiqueta" style="background:' + color + '">Evaluación</span>';
}
function textoHora(e) {
  if (e.todo) {
    const dias = Math.round((e.fin - e.ini) / DIA_MS);
    return dias > 1 ? "Todo el día · hasta el " + fechaCorta(new Date(e.fin - DIA_MS)) : "Todo el día";
  }
  const a = new Date(e.ini), b = new Date(e.fin);
  return hhmm(a) + "–" + hhmm(b) + (mismoDia(a, b) ? "" : " (" + fechaCorta(b) + ")");
}

// ==========================================================
//  HORARIO (bloques semanales)
// ==========================================================
function enSemestre(d) {
  const s = horario.semestre;
  if (!s || !s.inicio || !s.fin) return true;
  const a = deIso(s.inicio), b = deIso(s.fin);
  return (!a || d >= a) && (!b || d <= b);
}
const verHorarioEn = (d) => ajustes.verHorario && enSemestre(d);
function bloquesDelDia(d) {
  const dia = d.getDay();
  return bloquesVivos().filter(([, b]) => b.dia === dia).sort((x, y) => aMin(x[1].ini) - aMin(y[1].ini));
}

// ==========================================================
//  VISTA SEMANA y HORARIO (grilla de horas)
// ==========================================================
function rangoHoras(items) {
  let a = 8 * 60, b = 20 * 60;
  items.forEach(([i, f]) => { a = Math.min(a, i); b = Math.max(b, f); });
  return [Math.max(0, Math.floor(a / 60)), Math.min(24, Math.ceil(b / 60))];
}

// Reparte en carriles los elementos que se topan
function carriles(items) {
  items.sort((x, y) => x.a - y.a || y.b - x.b);
  let grupo = [], finGrupo = -1;
  const cerrar = () => { const n = Math.max(...grupo.map(g => g.carril)) + 1; grupo.forEach(g => g.n = n); grupo = []; };
  items.forEach(it => {
    if (grupo.length && it.a >= finGrupo) cerrar();
    const usados = grupo.filter(g => g.b > it.a).map(g => g.carril);
    let c = 0; while (usados.includes(c)) c++;
    it.carril = c;
    grupo.push(it);
    finGrupo = Math.max(finGrupo, it.b);
  });
  if (grupo.length) cerrar();
  return items;
}

function armarGrilla(contenedor, cabecera, columnas, h0, h1) {
  const alto = (h1 - h0) * ALTO_HORA;
  contenedor.style.setProperty("--cols", columnas.length);
  cabecera.style.setProperty("--cols", columnas.length);
  cabecera.innerHTML = "<span></span>" + columnas.map(c => '<span class="' + (c.hoy ? "hoy" : "") + '">' + c.etiqueta + "</span>").join("");
  contenedor.innerHTML = "";
  contenedor.style.height = alto + "px";
  const horas = document.createElement("div");
  horas.className = "sem-horas";
  for (let h = h0 + 1; h < h1; h++) horas.innerHTML += '<span style="top:' + (h - h0) * ALTO_HORA + 'px">' + h + "</span>";
  contenedor.appendChild(horas);
  return columnas.map(() => {
    const col = document.createElement("div");
    col.className = "sem-col";
    for (let h = h0 + 1; h < h1; h++) col.innerHTML += '<div class="linea-hora" style="top:' + (h - h0) * ALTO_HORA + 'px"></div>';
    contenedor.appendChild(col);
    return col;
  });
}

function ponerBarra(col, it, h0, html, color, clase, alTocar) {
  const b = document.createElement("button");
  b.className = "barra-ev" + (clase ? " " + clase : "");
  const top = (it.a - h0 * 60) / 60 * ALTO_HORA, alto = Math.max(18, (it.b - it.a) / 60 * ALTO_HORA - 2);
  const ancho = 100 / it.n;
  b.style.cssText = "top:" + top + "px;height:" + alto + "px;background:" + color + ";left:calc(" + (ancho * it.carril) + "% + 2px);width:calc(" + ancho + "% - 4px);right:auto";
  b.innerHTML = html;
  b.addEventListener("click", alTocar);
  col.appendChild(b);
}

function pintarSemana() {
  const lunes = lunesDe(fechaSel), domingo = sumarDias(lunes, 6);
  $("titulo").textContent = lunes.getMonth() === domingo.getMonth()
    ? lunes.getDate() + "–" + domingo.getDate() + " " + MESES[lunes.getMonth()]
    : fechaCorta(lunes) + " – " + fechaCorta(domingo);
  $("ver-horario").checked = !!ajustes.verHorario;
  const hoy = hoy0();
  const dias = [...Array(7)].map((_, i) => sumarDias(lunes, i));
  // Todo el día
  const todo = $("sem-todo");
  todo.innerHTML = "<span></span>";
  let hayTodo = false;
  dias.forEach(d => {
    const celda = document.createElement("div");
    eventosDelDia(d).filter(e => e.todo).forEach(e => {
      hayTodo = true;
      const c = document.createElement("button");
      c.className = "chip";
      c.style.background = colorEvento(e);
      c.textContent = e.ti || "Sin título";
      c.addEventListener("click", () => abrirEvento(e));
      celda.appendChild(c);
    });
    todo.appendChild(celda);
  });
  todo.hidden = !hayTodo;
  // Elementos con hora, por día
  const porDia = dias.map(d => {
    const a0 = d.getTime(), a1 = sumarDias(d, 1).getTime();
    const items = eventosDelDia(d).filter(e => !e.todo).map(e => ({
      e, a: Math.max(0, (e.ini - a0) / 6e4), b: Math.min(1440, (Math.min(e.fin, a1) - a0) / 6e4)
    }));
    if (verHorarioEn(d)) bloquesDelDia(d).forEach(([id, b]) => items.push({ id, bl: b, a: aMin(b.ini), b: aMin(b.fin) }));
    return carriles(items.map(it => (it.b - it.a < 15 ? Object.assign(it, { b: it.a + 15 }) : it)));
  });
  const [h0, h1] = rangoHoras(porDia.flat().map(it => [it.a, it.b]));
  const cols = armarGrilla($("sem-grilla"), $("sem-cab"),
    dias.map(d => ({ etiqueta: DIAS_C[d.getDay()] + "<br>" + d.getDate(), hoy: mismoDia(d, hoy) })), h0, h1);
  porDia.forEach((items, i) => {
    items.forEach(it => {
      if (it.e) {
        const e = it.e;
        ponerBarra(cols[i], it, h0, (e.tipo ? "📝 " : "") + esc(e.ti || "Sin título") +
          (it.b - it.a >= 45 ? "<small>" + hhmm(new Date(e.ini)) + "</small>" : ""), colorEvento(e), "", () => abrirEvento(e));
      } else {
        const r = horario.ramos[it.bl.ramo];
        ponerBarra(cols[i], it, h0, esc(r.n) + (it.b - it.a >= 45 && (it.bl.sala || r.sala) ? "<small>" + esc(it.bl.sala || r.sala) + "</small>" : ""),
          PALETA[r.c || 0], "horario", () => abrirBloque(it.id));
      }
    });
    if (mismoDia(dias[i], hoy)) {
      const m = new Date().getHours() * 60 + new Date().getMinutes();
      if (m > h0 * 60 && m < h1 * 60) {
        const l = document.createElement("div");
        l.className = "ahora";
        l.style.top = (m - h0 * 60) / 60 * ALTO_HORA + "px";
        cols[i].appendChild(l);
      }
    }
  });
}

function pintarHorario() {
  $("titulo").textContent = "Mi horario";
  const s = horario.semestre;
  $("semestre-linea").innerHTML = s && s.inicio && s.fin
    ? "Semestre: <b>" + fechaCorta(deIso(s.inicio)) + " " + deIso(s.inicio).getFullYear() + "</b> al <b>" + fechaCorta(deIso(s.fin)) + " " + deIso(s.fin).getFullYear() + "</b>"
    : "Toca aquí para poner las fechas de inicio y término del semestre";
  const bloques = bloquesVivos();
  const conSabado = bloques.some(([, b]) => b.dia === 6);
  const dias = conSabado ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
  const hoyDia = new Date().getDay();
  const porDia = dias.map(dia => carriles(bloques.filter(([, b]) => b.dia === dia).map(([id, b]) => ({ id, bl: b, a: aMin(b.ini), b: Math.max(aMin(b.fin), aMin(b.ini) + 15) }))));
  const [h0, h1] = rangoHoras(porDia.flat().map(it => [it.a, it.b]));
  const cols = armarGrilla($("hor-grilla"), $("hor-cab"), dias.map(d => ({ etiqueta: DIAS_C[d], hoy: d === hoyDia })), h0, h1);
  porDia.forEach((items, i) => items.forEach(it => {
    const r = horario.ramos[it.bl.ramo], sala = it.bl.sala || r.sala;
    ponerBarra(cols[i], it, h0, esc(r.n) + (it.b - it.a >= 50 ? "<small>" + it.bl.ini + "–" + it.bl.fin + (sala ? "<br>" + esc(sala) : "") + "</small>" : ""),
      PALETA[r.c || 0], "", () => abrirBloque(it.id));
  }));
  $("hor-vacio").hidden = bloques.length > 0;
  $("hor-grilla").hidden = $("hor-cab").hidden = bloques.length === 0;
}

// ==========================================================
//  PINTAR / NAVEGAR
// ==========================================================
function pintar() {
  document.querySelectorAll(".contenedor-cal .seg button").forEach(b => b.classList.toggle("activo", b.dataset.v === vista));
  $("v-mes").hidden = vista !== "mes";
  $("v-sem").hidden = vista !== "sem";
  $("v-hor").hidden = vista !== "hor";
  $("btn-ant").style.visibility = $("btn-sig").style.visibility = vista === "hor" ? "hidden" : "visible";
  if (vista === "mes") pintarMes();
  else if (vista === "sem") pintarSemana();
  else pintarHorario();
  pintarAvisoNotas();
}

document.querySelectorAll(".contenedor-cal .seg button").forEach(b => b.addEventListener("click", () => {
  vista = b.dataset.v;
  if (vista === "mes") mesVisto = new Date(fechaSel.getFullYear(), fechaSel.getMonth(), 1);
  pintar();
  cargarVista();
}));
function mover(n) {
  if (vista === "mes") {
    mesVisto = new Date(mesVisto.getFullYear(), mesVisto.getMonth() + n, 1);
    const hoy = hoy0();
    fechaSel = (hoy.getMonth() === mesVisto.getMonth() && hoy.getFullYear() === mesVisto.getFullYear()) ? hoy : new Date(mesVisto);
  } else if (vista === "sem") fechaSel = sumarDias(fechaSel, 7 * n);
  pintar();
  cargarVista();
}
$("btn-ant").addEventListener("click", () => mover(-1));
$("btn-sig").addEventListener("click", () => mover(1));
$("titulo").addEventListener("click", () => {
  if (vista === "hor") return;
  fechaSel = hoy0();
  mesVisto = new Date(fechaSel.getFullYear(), fechaSel.getMonth(), 1);
  pintar();
  cargarVista();
});
$("ver-horario").addEventListener("change", (e) => { ajustes.verHorario = e.target.checked; guardarAjustes(); pintar(); });
$("semestre-linea").addEventListener("click", abrirAjustes);

// Deslizar a los lados para cambiar de mes o semana
(() => {
  let x0 = null, y0 = 0;
  const zona = document.querySelector(".contenedor-cal");
  zona.addEventListener("touchstart", e => { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  zona.addEventListener("touchend", e => {
    if (x0 == null || vista === "hor") return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) mover(dx < 0 ? 1 : -1);
  }, { passive: true });
})();

// ==========================================================
//  CARGAR DESDE GOOGLE
// ==========================================================
const conectado = () => Nube.activa() && !!Nube.claveGuardada();

function rangoVista() {
  if (vista === "sem") { const l = lunesDe(fechaSel); return [l, sumarDias(l, 7)]; }
  const ini = lunesDe(mesVisto);
  return [ini, sumarDias(ini, 42)];
}

async function cargarCalendarios() {
  if (!conectado()) return;
  try {
    calendarios = await Nube.llamar("calendario.calendarios", {});
    guardar("miDiario.cal.lista", calendarios);
  } catch (e) { if (!e.sinConexion) estado(e.message); }
}

let pedido = 0;
async function cargarRango(desde, hasta, silencioso) {
  if (!conectado()) return;
  const mio = ++pedido;
  const ids = calendarios.length ? calendarios.map(c => c.id).filter(id => !ajustes.ocultos.includes(id)) : [];
  if (calendarios.length && !ids.length) return;
  if (!silencioso) estado("Actualizando…");
  try {
    const r = await Nube.llamar("calendario.eventos", { desde: desde.getTime(), hasta: hasta.getTime(), calendarios: ids });
    const a = desde.getTime(), b = hasta.getTime();
    // reemplaza lo que había en ese rango para esos calendarios
    eventos = eventos.filter(e => !(e.ini < b && e.fin > a && (!ids.length || ids.includes(e.cal))));
    const vistos = new Set(eventos.map(claveEv));
    r.eventos.forEach(e => { if (!vistos.has(claveEv(e))) eventos.push(e); });
    guardarEventos();
    if (!silencioso && mio === pedido) estado("");
    pintar();
  } catch (e) {
    if (mio === pedido || silencioso) estado(e.sinConexion ? "Sin conexión: mostrando lo último guardado." : e.message);
  }
}

let tCarga;
function cargarVista() {
  clearTimeout(tCarga);
  tCarga = setTimeout(() => { const [a, b] = rangoVista(); cargarRango(a, b); }, 250);
}

// Pruebas ya pasadas: las busca desde el inicio del semestre (o 4 meses atrás)
function cargarPruebasPasadas() {
  const s = horario.semestre && deIso(horario.semestre.inicio);
  const desde = s && s > sumarDias(hoy0(), -240) ? s : sumarDias(hoy0(), -120);
  return cargarRango(desde, new Date(), true);
}

// ==========================================================
//  PRUEBAS SIN NOTA
// ==========================================================
// nota de una evaluación: la del evento, o la que se puso en Universidad
const notaDe = (e) => (window.Uni ? Uni.notaDeEvento(e.cal + "|" + e.id) : null) || e.nota;
function pruebasSinNota() {
  const ahora = Date.now(), lim = Date.now() - 240 * DIA_MS;
  return eventos.filter(e => visible(e) && e.tipo && !notaDe(e) && e.fin <= ahora && e.fin > lim).sort((a, b) => a.ini - b.ini);
}
function pintarAvisoNotas() {
  const p = pruebasSinNota(), b = $("aviso-notas");
  b.hidden = !p.length;
  if (!p.length) return;
  b.innerHTML = "📝 " + (p.length === 1 ? "La evaluación «" + esc(p[0].ti) + "» ya pasó: ¿agregas la nota?" : "Tienes " + p.length + " evaluaciones sin nota. Toca para agregarlas.");
}
$("aviso-notas").addEventListener("click", () => { const p = pruebasSinNota(); if (p.length) abrirEvento(p[0], true); });

// ==========================================================
//  HOJAS (paneles inferiores)
// ==========================================================
let hojaAbierta = null, alCerrar = null;
function abrirHoja(id, despues) {
  if (hojaAbierta) $(hojaAbierta).hidden = true;
  hojaAbierta = id;
  alCerrar = despues || null;
  $("velo").hidden = false;
  $(id).hidden = false;
  $(id).scrollTop = 0;
}
function cerrarHoja() {
  if (!hojaAbierta) return;
  $(hojaAbierta).hidden = true;
  hojaAbierta = null;
  $("velo").hidden = true;
  const f = alCerrar; alCerrar = null;
  if (f) f();
}
$("velo").addEventListener("click", cerrarHoja);
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarHoja(); });

function llenarRamos(select, elegido, conNuevo, conNinguno) {
  select.innerHTML = (conNinguno ? '<option value="">Sin ramo</option>' : "") +
    ramosVivos().map(([id, r]) => '<option value="' + id + '">' + esc(r.n) + "</option>").join("") +
    (conNuevo ? '<option value="+">＋ Nuevo ramo…</option>' : "");
  if (elegido != null) select.value = elegido;
}

// ==========================================================
//  EDITOR DE EVENTOS
// ==========================================================
let evEditado = null, tipoSel = "";

function marcarTipo(t) {
  tipoSel = t;
  document.querySelectorAll("#he-tipo button").forEach(b => b.classList.toggle("activo", b.dataset.t === t));
  $("he-fila-ramo").hidden = !t;
  actualizarFilaNota();
}
function actualizarFilaNota() {
  // la nota aparece en pruebas que ya terminaron
  const fin = fechasDelEditor();
  $("he-fila-nota").hidden = !(tipoSel && fin && fin.fin <= Date.now());
}
function actualizarTodoDia() {
  const todo = $("he-todo").checked;
  document.querySelectorAll("#hoja-evento .he-hora").forEach(x => x.hidden = todo);
  document.querySelector("#hoja-evento .he-dia").hidden = !todo;
  actualizarFilaNota();
}
document.querySelectorAll("#he-tipo button").forEach(b => b.addEventListener("click", () => {
  if (evEditado && evEditado.rec) return;
  marcarTipo(b.dataset.t);
  if (b.dataset.t && !$("he-ramo").value && ramosVivos().length === 1) $("he-ramo").value = ramosVivos()[0][0];
}));
$("he-todo").addEventListener("change", actualizarTodoDia);
["he-fecha", "he-ini", "he-fin", "he-fecha-fin"].forEach(id => $(id).addEventListener("change", () => {
  if (id === "he-fecha" && $("he-fecha-fin").value < $("he-fecha").value) $("he-fecha-fin").value = $("he-fecha").value;
  if (id === "he-ini" && aMin($("he-fin").value) <= aMin($("he-ini").value)) {
    const m = Math.min(aMin($("he-ini").value) + 60, 23 * 60 + 59);
    $("he-fin").value = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  }
  actualizarFilaNota();
}));
$("he-ramo").addEventListener("change", () => {
  if ($("he-ramo").value !== "+") return;
  $("he-ramo").value = "";
  const volver = guardarBorradorEvento();
  abrirRamo(null, (idNuevo) => { restaurarBorradorEvento(volver, idNuevo); });
});

function guardarBorradorEvento() {
  const ids = ["he-ti", "he-todo", "he-fecha", "he-ini", "he-fin", "he-fecha-fin", "he-cal", "he-lugar", "he-nota"];
  const b = { ev: evEditado, tipo: tipoSel };
  ids.forEach(id => b[id] = $(id).type === "checkbox" ? $(id).checked : $(id).value);
  return b;
}
function restaurarBorradorEvento(b, idRamo) {
  abrirEvento(b.ev, false, true);
  Object.keys(b).forEach(id => { if (id.startsWith("he-")) { if ($(id).type === "checkbox") $(id).checked = b[id]; else $(id).value = b[id]; } });
  marcarTipo(b.tipo);
  llenarRamos($("he-ramo"), idRamo || "", true, true);
  actualizarTodoDia();
}

function fechasDelEditor() {
  const d = deIso($("he-fecha").value);
  if (!d) return null;
  if ($("he-todo").checked) {
    const f = deIso($("he-fecha-fin").value) || d;
    return { ini: d.getTime(), fin: sumarDias(f < d ? d : f, 1).getTime() };
  }
  const ini = new Date(d); ini.setMinutes(aMin($("he-ini").value));
  const fin = new Date(d); fin.setDate(fin.getDate() + (evEditado && evEditado.diasExtra || 0)); fin.setMinutes(aMin($("he-fin").value));
  return { ini: ini.getTime(), fin: fin.getTime() };
}

function abrirEvento(e, enfocarNota, sinReiniciar) {
  evEditado = e || null;
  const nuevo = !e;
  const soloLectura = !!(e && e.rec);
  $("he-titulo-hoja").textContent = nuevo ? "Nuevo evento" : soloLectura ? "Evento que se repite" : "Editar evento";
  $("he-repite").hidden = !soloLectura;
  $("he-error").hidden = true;
  // calendarios donde se puede escribir
  const propios = calendarios.filter(c => c.propio || (e && c.id === e.cal));
  const opciones = propios.length ? propios : [{ id: "primary", n: "Mi calendario", principal: true }];
  $("he-cal").innerHTML = opciones.map(c => '<option value="' + esc(c.id) + '">' + esc(c.n) + "</option>").join("");
  if (sinReiniciar) { abrirHoja("hoja-evento"); return; }
  if (nuevo) {
    const base = vista === "mes" || vista === "sem" ? fechaSel : hoy0();
    const ahora = new Date();
    let h = mismoDia(base, ahora) ? Math.min(ahora.getHours() + 1, 22) : 10;
    $("he-ti").value = "";
    $("he-todo").checked = false;
    $("he-fecha").value = $("he-fecha-fin").value = iso(base);
    $("he-ini").value = String(h).padStart(2, "0") + ":00";
    $("he-fin").value = String(h + 1).padStart(2, "0") + ":00";
    $("he-lugar").value = "";
    $("he-nota").value = "";
    const principal = opciones.find(c => c.principal) || opciones[0];
    $("he-cal").value = principal.id;
    llenarRamos($("he-ramo"), "", true, true);
    marcarTipo("");
  } else {
    const a = new Date(e.ini), b = new Date(e.fin);
    $("he-ti").value = e.ti || "";
    $("he-todo").checked = !!e.todo;
    $("he-fecha").value = iso(a);
    $("he-fecha-fin").value = iso(e.todo ? new Date(e.fin - DIA_MS) : a);
    $("he-ini").value = e.todo ? "10:00" : hhmm(a);
    $("he-fin").value = e.todo ? "11:00" : hhmm(b);
    // evento con hora que termina otro día: se respeta la cantidad de días
    const b0 = new Date(b); b0.setHours(0, 0, 0, 0); const a0 = new Date(a); a0.setHours(0, 0, 0, 0);
    e.diasExtra = e.todo ? 0 : Math.round((b0 - a0) / DIA_MS);
    $("he-lugar").value = e.lugar || "";
    $("he-nota").value = notaDe(e) ? notaTexto(notaDe(e)) : "";
    $("he-cal").value = e.cal;
    llenarRamos($("he-ramo"), e.ramo || "", true, true);
    if (e.ramo && !horario.ramos[e.ramo]) $("he-ramo").value = "";
    marcarTipo(e.tipo ? "evaluacion" : "");
  }
  actualizarTodoDia();
  ["he-ti", "he-todo", "he-fecha", "he-ini", "he-fin", "he-fecha-fin", "he-cal", "he-lugar", "he-nota", "he-ramo"].forEach(id => $(id).disabled = soloLectura);
  $("he-guardar").hidden = $("he-borrar").hidden = soloLectura;
  $("he-borrar").style.visibility = nuevo ? "hidden" : "visible";
  $("he-cancelar").textContent = soloLectura ? "Cerrar" : "Cancelar";
  abrirHoja("hoja-evento");
  if (enfocarNota && !$("he-fila-nota").hidden) setTimeout(() => $("he-nota").focus(), 150);
  else if (nuevo) setTimeout(() => $("he-ti").focus(), 150);
}

function errorEvento(t) { $("he-error").textContent = t; $("he-error").hidden = false; }

function leerNota() {
  const s = $("he-nota").value.trim().replace(",", ".");
  if (!s || $("he-fila-nota").hidden) return { ok: true, v: "" };
  const n = Number(s);
  if (!isFinite(n) || n < 1 || n > 7) return { ok: false };
  return { ok: true, v: String(Math.round(n * 10) / 10) };
}

$("he-cancelar").addEventListener("click", cerrarHoja);
$("he-guardar").addEventListener("click", async () => {
  if (!conectado()) return errorEvento("Para crear eventos, la app tiene que estar conectada a tu script de Google.");
  const f = fechasDelEditor();
  if (!f) return errorEvento("Elige una fecha.");
  if (!(f.fin > f.ini)) return errorEvento("La hora de término debe ser después del inicio.");
  const nota = leerNota();
  if (!nota.ok) return errorEvento("La nota debe ser un número entre 1,0 y 7,0.");
  const e = evEditado;
  const datos = {
    cal: $("he-cal").value, ti: $("he-ti").value.trim() || "Sin título", ini: f.ini, fin: f.fin, todo: $("he-todo").checked,
    lugar: $("he-lugar").value.trim(), desc: e ? e.desc || "" : "",
    tipo: tipoSel, ramo: tipoSel ? $("he-ramo").value : "", nota: tipoSel ? (nota.v || (e && $("he-fila-nota").hidden ? notaDe(e) || "" : "")) : ""
  };
  if (e) { datos.id = e.id; datos.calAnterior = e.cal; }
  const btn = $("he-guardar");
  btn.disabled = true; btn.textContent = "Guardando…";
  try {
    const r = await Nube.llamar("calendario.guardar", datos);
    if (e) eventos = eventos.filter(x => claveEv(x) !== claveEv(e));
    eventos.push(r.evento);
    // la evaluación queda en las notas de su ramo (Universidad)
    try {
      if (e && (e.cal !== r.evento.cal || e.id !== r.evento.id || !r.evento.tipo)) Uni.desvincularEvento(e.cal + "|" + e.id);
      if (r.evento.tipo && r.evento.ramo) Uni.vincularEvento(r.evento);
    } catch (x) {}
    guardarEventos();
    cerrarHoja();
    aviso(e ? (nota.v && nota.v !== (e.nota || "") ? "Nota guardada" : "Evento actualizado") : "Evento creado");
    pintar();
  } catch (err) {
    errorEvento(err.sinConexion ? "Sin conexión. Inténtalo de nuevo cuando tengas internet." : err.message);
  } finally { btn.disabled = false; btn.textContent = "Guardar"; }
});

$("he-borrar").addEventListener("click", async () => {
  const e = evEditado;
  if (!e || !conectado()) return;
  if (!confirm("¿Eliminar «" + (e.ti || "Sin título") + "» de Google Calendar?")) return;
  const btn = $("he-borrar");
  btn.disabled = true;
  try {
    await Nube.llamar("calendario.borrar", { cal: e.cal, id: e.id });
    try { Uni.desvincularEvento(e.cal + "|" + e.id); } catch (x) {}
    eventos = eventos.filter(x => claveEv(x) !== claveEv(e));
    guardarEventos();
    cerrarHoja();
    aviso("Evento eliminado");
    pintar();
  } catch (err) {
    errorEvento(err.sinConexion ? "Sin conexión. Inténtalo de nuevo cuando tengas internet." : err.message);
  } finally { btn.disabled = false; }
});

// ==========================================================
//  EDITOR DE CLASES DEL HORARIO
// ==========================================================
let bloqueEditado = null;
function abrirBloque(id, sinReiniciar) {
  if (!ramosVivos().length) { aviso("Primero agrega un ramo"); abrirRamo(null, (nuevo) => { if (nuevo) abrirBloque(null); }); return; }
  bloqueEditado = id;
  const b = id ? horario.bloques[id] : null;
  $("hb-titulo").textContent = b ? "Editar clase" : "Nueva clase";
  if (!sinReiniciar) {
    llenarRamos($("hb-ramo"), b ? b.ramo : ramosVivos()[0][0], true, false);
    $("hb-dia").value = String(b ? b.dia : (vista === "hor" ? Math.min(Math.max(new Date().getDay(), 1), 5) : Math.max(fechaSel.getDay(), 1)));
    $("hb-ini").value = b ? b.ini : "08:30";
    $("hb-fin").value = b ? b.fin : "10:00";
    $("hb-sala").value = b ? b.sala || "" : "";
  }
  $("hb-borrar").style.visibility = b ? "visible" : "hidden";
  abrirHoja("hoja-bloque");
}
$("hb-ramo").addEventListener("change", () => {
  if ($("hb-ramo").value !== "+") return;
  const guardado = { dia: $("hb-dia").value, ini: $("hb-ini").value, fin: $("hb-fin").value, sala: $("hb-sala").value, id: bloqueEditado };
  abrirRamo(null, (nuevo) => {
    abrirBloque(guardado.id, true);
    llenarRamos($("hb-ramo"), nuevo || ramosVivos()[0][0], true, false);
    $("hb-dia").value = guardado.dia; $("hb-ini").value = guardado.ini; $("hb-fin").value = guardado.fin; $("hb-sala").value = guardado.sala;
  });
});
$("hb-cancelar").addEventListener("click", cerrarHoja);
$("hb-guardar").addEventListener("click", () => {
  const ini = $("hb-ini").value, fin = $("hb-fin").value;
  if (!ini || !fin || aMin(fin) <= aMin(ini)) { aviso("La clase debe terminar después de empezar"); return; }
  const id = bloqueEditado || nuevoId();
  const prev = horario.bloques[id];
  horario.bloques[id] = { ramo: $("hb-ramo").value, dia: Number($("hb-dia").value), ini, fin, sala: $("hb-sala").value.trim(), t: ahoraT(prev && prev.t) };
  cambiosHorario(bloqueEditado ? "Clase actualizada" : "Clase agregada");
});
$("hb-borrar").addEventListener("click", () => {
  const id = bloqueEditado;
  if (!id || !confirm("¿Quitar esta clase del horario?")) return;
  horario.bloques[id] = { borrado: true, t: ahoraT(horario.bloques[id].t) };
  cambiosHorario("Clase quitada");
});

// ==========================================================
//  EDITOR DE RAMOS
// ==========================================================
let ramoEditado = null, colorRamo = 0, alTerminarRamo = null;
function abrirRamo(id, despues) {
  ramoEditado = id;
  alTerminarRamo = despues || null;
  const r = id ? horario.ramos[id] : null;
  $("hr-titulo").textContent = r ? "Editar ramo" : "Nuevo ramo";
  $("hr-n").value = r ? r.n : "";
  $("hr-prof").value = r ? r.prof || "" : "";
  $("hr-sala").value = r ? r.sala || "" : "";
  const sc = $("hr-cod");
  sc.innerHTML = '<option value="">Sin vincular</option>' + Uni.MALLA.map(m => '<option value="' + m.c + '">' + m.c + " · " + esc(m.n) + "</option>").join("");
  sc.value = r && r.cod ? r.cod : "";
  // el color nuevo es el primero que no se esté usando
  const usados = ramosVivos().map(([, x]) => x.c || 0);
  colorRamo = r ? r.c || 0 : ([0, 1, 2, 3, 4, 5].find(c => !usados.includes(c)) ?? usados.length % 6);
  pintarColoresRamo();
  $("hr-borrar").style.visibility = r ? "visible" : "hidden";
  abrirHoja("hoja-ramo", () => { const f = alTerminarRamo; alTerminarRamo = null; if (f) f(null); });
  setTimeout(() => { if (!r) $("hr-n").focus(); }, 150);
}
function pintarColoresRamo() {
  $("hr-colores").innerHTML = PALETA.map((c, i) => '<button data-c="' + i + '" class="' + (i === colorRamo ? "activo" : "") + '" style="background:' + c + '" aria-label="' + NOMBRES_COLOR[i] + '"></button>').join("");
  $("hr-colores").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { colorRamo = Number(b.dataset.c); pintarColoresRamo(); }));
}
function terminarRamo(idResultado) {
  const f = alTerminarRamo;
  alTerminarRamo = null;
  alCerrar = null;
  cerrarHoja();
  if (f) f(idResultado);
}
$("hr-cod").addEventListener("change", () => {
  const m = Uni.porCodigo[$("hr-cod").value];
  if (m && !$("hr-n").value.trim()) $("hr-n").value = m.n;
});
$("hr-cancelar").addEventListener("click", () => terminarRamo(null));
$("hr-guardar").addEventListener("click", () => {
  const n = $("hr-n").value.trim();
  if (!n) { aviso("Escribe el nombre del ramo"); $("hr-n").focus(); return; }
  const id = ramoEditado || nuevoId();
  const prev = horario.ramos[id];
  horario.ramos[id] = { n, prof: $("hr-prof").value.trim(), sala: $("hr-sala").value.trim(), c: colorRamo, cod: $("hr-cod").value, t: ahoraT(prev && prev.t) };
  // el ramo vinculado queda «cursando» en Universidad
  if ($("hr-cod").value) { const rec = Uni.registro($("hr-cod").value); if (!rec.estado) Uni.guardar($("hr-cod").value, { estado: "cursando", per: Uni.periodoActual() }); }
  cambiosHorario(ramoEditado ? "Ramo actualizado" : "Ramo agregado", true);
  terminarRamo(id);
});
$("hr-borrar").addEventListener("click", () => {
  const id = ramoEditado;
  if (!id) return;
  const clases = bloquesVivos().filter(([, b]) => b.ramo === id);
  if (!confirm("¿Eliminar el ramo «" + horario.ramos[id].n + "»" + (clases.length ? " y sus " + clases.length + " clase" + (clases.length > 1 ? "s" : "") + " del horario" : "") + "?")) return;
  horario.ramos[id] = { borrado: true, t: ahoraT(horario.ramos[id].t) };
  clases.forEach(([bid, b]) => horario.bloques[bid] = { borrado: true, t: ahoraT(b.t) });
  cambiosHorario("Ramo eliminado", true);
  terminarRamo(null);
});

// ==========================================================
//  AJUSTES: calendarios visibles, semestre y ramos
// ==========================================================
let ocultosAntes = "";
function abrirAjustes() {
  ocultosAntes = JSON.stringify(ajustes.ocultos);
  const lista = $("aj-cals");
  lista.innerHTML = calendarios.length ? "" : '<p class="pista">' + (conectado() ? "Cargando tus calendarios…" : "Conecta la app a Google para ver tus calendarios.") + "</p>";
  calendarios.forEach(c => {
    const fila = document.createElement("label");
    fila.className = "aj-fila";
    fila.innerHTML = '<input type="checkbox"' + (ajustes.ocultos.includes(c.id) ? "" : " checked") + '><span>' + esc(c.n) + '</span><button class="punto" aria-label="Cambiar color" style="background:' + colorCal(c.id) + ';border:0;width:22px;height:22px;margin-left:auto"></button>';
    fila.querySelector("input").addEventListener("change", (ev) => {
      ajustes.ocultos = ajustes.ocultos.filter(x => x !== c.id);
      if (!ev.target.checked) ajustes.ocultos.push(c.id);
      guardarAjustes();
    });
    fila.querySelector("button").addEventListener("click", (ev) => {
      ev.preventDefault();
      const actual = PALETA.indexOf(colorCal(c.id));
      ajustes.colores[c.id] = (actual + 1) % PALETA.length;
      guardarAjustes();
      ev.target.style.background = colorCal(c.id);
    });
    lista.appendChild(fila);
  });
  const s = horario.semestre || {};
  $("aj-ini").value = s.inicio || "";
  $("aj-fin").value = s.fin || "";
  pintarRamosAjustes();
  abrirHoja("hoja-ajustes", terminarAjustes);
}
function pintarRamosAjustes() {
  const cont = $("aj-ramos");
  const ramos = ramosVivos();
  cont.innerHTML = ramos.length ? "" : '<p class="pista">Aún no tienes ramos.</p>';
  ramos.forEach(([id, r]) => {
    const b = document.createElement("button");
    b.className = "aj-fila";
    b.innerHTML = '<span class="punto" style="background:' + PALETA[r.c || 0] + '"></span><span>' + esc(r.n) + "</span><small>" + esc([r.prof, r.sala && "Sala " + r.sala].filter(Boolean).join(" · ")) + "</small>";
    b.addEventListener("click", () => { terminarAjustes(); alCerrar = null; abrirRamo(id, () => abrirAjustes()); });
    cont.appendChild(b);
  });
}
function terminarAjustes() {
  const ini = $("aj-ini").value, fin = $("aj-fin").value;
  const s = horario.semestre || {};
  if ((ini || fin) && (ini !== (s.inicio || "") || fin !== (s.fin || ""))) {
    if (ini && fin && fin < ini) aviso("El término del semestre es antes del inicio: no lo guardé");
    else { horario.semestre = { inicio: ini, fin: fin, t: ahoraT(s.t) }; cambiosHorario("Semestre guardado", true); }
  }
  if (JSON.stringify(ajustes.ocultos) !== ocultosAntes) cargarVista();
  pintar();
}
$("aj-nuevo-ramo").addEventListener("click", () => { terminarAjustes(); alCerrar = null; abrirRamo(null, () => abrirAjustes()); });
$("aj-listo").addEventListener("click", cerrarHoja);
$("btn-ajustes").addEventListener("click", async () => {
  abrirAjustes();
  if (!calendarios.length && conectado()) { await cargarCalendarios(); if (hojaAbierta === "hoja-ajustes") { alCerrar = null; abrirAjustes(); } }
});

// ==========================================================
//  RESPALDO DEL HORARIO EN GOOGLE
// ==========================================================
function cambiosHorario(texto, sinCerrar) {
  horario.pendiente = true;
  guardarHorario();
  if (!sinCerrar) { alCerrar = null; cerrarHoja(); }
  if (texto) aviso(texto);
  pintar();
  programarHorario();
}

let tHor, subiendo = false, otraVez = false;
function programarHorario() { clearTimeout(tHor); tHor = setTimeout(sincronizarHorario, 600); }
async function sincronizarHorario() {
  if (!conectado()) return;
  if (subiendo) { otraVez = true; return; }
  subiendo = true;
  try {
    // se manda todo (es poco); el script se queda con lo más reciente de cada ramo y clase
    const r = await Nube.llamar("horario.sincronizar", { ramos: horario.ramos, bloques: horario.bloques, semestre: horario.semestre });
    const mezclar = (local, remoto) => {
      const out = Object.assign({}, remoto);
      Object.keys(local).forEach(id => { if (!out[id] || (local[id].t || 0) > (out[id].t || 0)) out[id] = local[id]; });
      return out;
    };
    horario.ramos = mezclar(horario.ramos, r.ramos || {});
    horario.bloques = mezclar(horario.bloques, r.bloques || {});
    if (r.semestre && (!horario.semestre || (r.semestre.t || 0) >= (horario.semestre.t || 0))) horario.semestre = r.semestre;
    horario.pendiente = false;
    guardarHorario();
    if (!hojaAbierta) pintar();
  } catch (e) {
    if (!e.sinConexion) estado("No pude guardar el horario en Google: " + e.message);
  } finally {
    subiendo = false;
    if (otraVez) { otraVez = false; programarHorario(); }
  }
}

// ==========================================================
//  BOTÓN +
// ==========================================================
$("btn-nuevo").addEventListener("click", () => {
  if (vista === "hor") abrirBloque(null);
  else abrirEvento(null);
});

// ==========================================================
//  INICIO
// ==========================================================
(async function iniciar() {
  const h = location.hash.replace("#", "");
  if (["mes", "sem", "hor"].includes(h)) vista = h;
  pintar();
  if (!Nube.activa()) { estado("Modo local: conecta el script de Google para ver tu calendario."); return; }
  if (!conectado()) return;
  sincronizarHorario();
  await cargarCalendarios();
  const [a, b] = rangoVista();
  await cargarRango(a, b);
  cargarPruebasPasadas();
})();
