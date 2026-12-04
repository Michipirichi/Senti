// ===== Mi Diario — Finanzas =====
const $ = (id) => document.getElementById(id);
try {
  const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
  if (!ses || (Nube.activa() && !ses.clave)) location.replace("index.html");
} catch (e) {}

const PALETA = ["#92a1c3", "#f3a0ad", "#cca1c9", "#bed1e3", "#bfdccf", "#ffd3dd"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const CUENTAS = { banco: "Banco", alcancia: "Alcancía", beca: "Beca alimentación" };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const guardarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const miles = (n) => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const plata = (n) => (n < 0 ? "− " : "") + "$ " + miles(n);
const aNumero = (s) => { const d = String(s || "").replace(/[^\d]/g, ""); return d ? Number(d) : 0; };
const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const mesDe = (f) => String(f || "").slice(0, 7);
const hoyIso = () => iso(new Date());
const ahoraT = (p) => Math.max(Date.now(), ((p && p.t) || 0) + 1);
const nuevoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let tAviso;
function aviso(t, ms) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.remove("show"), ms || 2400); }

// ==========================================================
//  DATOS
// ==========================================================
let movs = leer("miDiario.fin.movs", {});
let config = leer("miDiario.fin.config", {});
let pend = leer("miDiario.fin.pend", { movs: [], config: [] });
const vivos = () => Object.entries(movs).filter(([, m]) => m && !m.borrado);
function guardarTodo() { guardarLS("miDiario.fin.movs", movs); guardarLS("miDiario.fin.config", config); guardarLS("miDiario.fin.pend", pend); }
function cambiarMov(id, datos) {
  movs[id] = datos ? Object.assign({}, datos, { t: ahoraT(movs[id]) }) : { borrado: true, t: ahoraT(movs[id]) };
  if (!pend.movs.includes(id)) pend.movs.push(id);
  guardarTodo(); programarSync();
}
function cambiarConfig(id, datos) {
  config[id] = datos ? Object.assign({}, datos, { t: ahoraT(config[id]) }) : { borrado: true, t: ahoraT(config[id]) };
  if (!pend.config.includes(id)) pend.config.push(id);
  guardarTodo(); programarSync();
}

// Categorías iniciales (si en Google ya hay otras, ganan esas)
const CATS_INICIALES = [
  ["comida", "Comida", "🍔", 1, "gasto"], ["transporte", "Transporte", "🚌", 0, "gasto"], ["u", "U", "📚", 3, "gasto"],
  ["gustos", "Gustos", "🎁", 2, "gasto"], ["casa", "Casa", "🏠", 4, "gasto"], ["salud", "Salud", "💊", 5, "gasto"],
  ["diezmo", "Diezmo", "🙏", 2, "gasto"], ["otros", "Otros", "✨", 0, "gasto"],
  ["beca-alim", "Beca de alimentación", "🍽️", 4, "ingreso"], ["beca", "Beca", "🎓", 3, "ingreso"],
  ["mesada", "Mesada", "💝", 1, "ingreso"], ["trabajo", "Trabajo", "💼", 0, "ingreso"], ["otros-ing", "Otros ingresos", "✨", 5, "ingreso"]
];
if (!Object.keys(config).some(k => k.startsWith("cat:"))) {
  CATS_INICIALES.forEach(([id, n, e, c, tipo]) => {
    config["cat:" + id] = { n, e, c, tipo, tope: 0, sinDA: id === "beca-alim", cuenta: id === "beca-alim" ? "beca" : "", t: 1 };
    pend.config.push("cat:" + id);
  });
  if (!config.ajustes) { config.ajustes = { diezmo: 10, ahorro: 20, t: 1 }; pend.config.push("ajustes"); }
  guardarTodo();
}
const ajustes = () => Object.assign({ diezmo: 10, ahorro: 20 }, config.ajustes && !config.ajustes.borrado ? config.ajustes : {});
const cats = (tipo) => Object.entries(config).filter(([k, c]) => k.startsWith("cat:") && c && !c.borrado && (!tipo || c.tipo === tipo))
  .map(([k, c]) => Object.assign({ id: k.slice(4) }, c));
const cat = (id) => { const c = config["cat:" + id]; return c && !c.borrado ? Object.assign({ id }, c) : null; };
const fijos = () => Object.entries(config).filter(([k, f]) => k.startsWith("fijo:") && f && !f.borrado).map(([k, f]) => Object.assign({ id: k.slice(5) }, f));
const deudas = () => Object.entries(config).filter(([k, d]) => k.startsWith("deuda:") && d && !d.borrado).map(([k, d]) => Object.assign({ id: k.slice(6) }, d));
const pagosDeuda = (id) => vivos().filter(([, m]) => m.deuda === id && m.tipo === "gasto").map(([, m]) => m);
const metas = () => Object.entries(config).filter(([k, m]) => k.startsWith("meta:") && m && !m.borrado).map(([k, m]) => Object.assign({ id: k.slice(5) }, m));

// ---------- Gastos e ingresos fijos: se crean solos este mes (y el anterior, si faltó) ----------
function crearFijos() {
  const hoy = new Date(), hoyS = hoyIso();
  const meses = [iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)).slice(0, 7), hoyS.slice(0, 7)];
  let creados = 0;
  fijos().forEach(f => {
    meses.forEach(mes => {
      if (mes < f.desde) return;
      const id = f.id + "-" + mes;
      if (movs[id]) return;   // ya existe (o lo borraste a propósito)
      const ultimo = new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).getDate();
      const fecha = mes + "-" + String(Math.min(f.dia || 1, ultimo)).padStart(2, "0");
      if (fecha > hoyS) return;
      cambiarMov(id, { tipo: f.tipo, monto: f.monto, desc: f.desc, cat: f.cat, cuenta: f.cuenta, hacia: f.hacia || "", sinDA: !!f.sinDA, fijo: f.id, f: fecha });
      creados++;
    });
  });
  return creados;
}

// ==========================================================
//  CÁLCULOS
// ==========================================================
function saldos() {
  const s = { banco: 0, alcancia: 0, beca: 0 };
  vivos().forEach(([, m]) => {
    if (m.tipo === "ingreso" || m.tipo === "ajuste") s[m.cuenta] = (s[m.cuenta] || 0) + m.monto;
    else if (m.tipo === "gasto") s[m.cuenta] = (s[m.cuenta] || 0) - m.monto;
    else if (m.tipo === "transf") { s[m.cuenta] = (s[m.cuenta] || 0) - m.monto; s[m.hacia] = (s[m.hacia] || 0) + m.monto; }
  });
  return s;
}
// diezmo y ahorro que le tocan a un ingreso (el ahorro es sobre lo que queda después del diezmo)
function reparto(m) {
  const c = cat(m.cat);
  if (m.tipo !== "ingreso" || m.cuenta !== "banco" || m.sinDA || (c && c.sinDA)) return null;
  const a = ajustes();
  const diezmo = Math.round(m.monto * a.diezmo / 100);
  const ahorro = Math.round((m.monto - diezmo) * a.ahorro / 100);
  return { diezmo, ahorro, queda: m.monto - diezmo - ahorro };
}
function resumenMes(mes) {
  const r = { ing: 0, gas: 0, porCat: {}, diezmo: 0, ahorro: 0, diezmoDado: 0, ahorroDado: 0, retiros: 0 };
  vivos().forEach(([, m]) => {
    if (mesDe(m.f) !== mes) return;
    if (m.tipo === "ingreso") { r.ing += m.monto; const p = reparto(m); if (p) { r.diezmo += p.diezmo; r.ahorro += p.ahorro; } }
    else if (m.tipo === "gasto") { r.gas += m.monto; r.porCat[m.cat] = (r.porCat[m.cat] || 0) + m.monto; if (m.cat === "diezmo") r.diezmoDado += m.monto; }
    else if (m.tipo === "transf") {
      if (m.cuenta === "banco" && m.hacia === "alcancia") r.ahorroDado += m.monto;
      if (m.cuenta === "alcancia" && m.hacia === "banco") r.retiros += m.monto;
    }
  });
  return r;
}

// Diezmo y ahorro pendientes, acumulados entre meses (lo dado paga primero los meses más antiguos)
function pendientesDA() {
  const porMes = {}, dado = { diezmo: 0, ahorro: 0 };
  vivos().forEach(([, m]) => {
    const p = reparto(m);
    if (p) { const x = porMes[mesDe(m.f)] = porMes[mesDe(m.f)] || { diezmo: 0, ahorro: 0 }; x.diezmo += p.diezmo; x.ahorro += p.ahorro; }
    if (m.tipo === "gasto" && m.cat === "diezmo") dado.diezmo += m.monto;
    if (m.tipo === "transf" && m.cuenta === "banco" && m.hacia === "alcancia") dado.ahorro += m.monto;
  });
  const out = {};
  ["diezmo", "ahorro"].forEach(k => {
    let resto = dado[k], falta = 0;
    const meses = [];
    Object.keys(porMes).sort().forEach(mes => {
      const debe = porMes[mes][k], cubre = Math.min(resto, debe);
      resto -= cubre;
      if (debe - cubre > 0) { falta += debe - cubre; meses.push(mes); }
    });
    out[k] = { falta, meses };
  });
  return out;
}
const nombreMeses = (ms) => {
  const n = ms.map(m => MESES[+m.slice(5, 7) - 1] + (+m.slice(0, 4) !== new Date().getFullYear() ? " " + m.slice(0, 4) : ""));
  return n.length > 1 ? n.slice(0, -1).join(", ") + " y " + n[n.length - 1] : n[0] || "";
};
const fechaCorta = (f) => { const d = new Date(f + "T12:00:00"); return ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][d.getDay()] + " " + d.getDate() + " " + MESES[d.getMonth()].slice(0, 3); };

// ==========================================================
//  PINTAR
// ==========================================================
let mesSel = hoyIso().slice(0, 7);
function moverMes(n) {
  const d = new Date(+mesSel.slice(0, 4), +mesSel.slice(5, 7) - 1 + n, 1);
  mesSel = iso(d).slice(0, 7);
  pintar();
}
$("mes-ant").addEventListener("click", () => moverMes(-1));
$("mes-sig").addEventListener("click", () => moverMes(1));
$("mes-tit").addEventListener("click", () => { mesSel = hoyIso().slice(0, 7); pintar(); });

function pintarPorPagar(s) {
  const pd = pendientesDA(), hoy = hoyIso();
  const filas = [];
  let total = 0;
  if (pd.diezmo.falta > 0) { total += pd.diezmo.falta; filas.push({ tipo: "diezmo", t: "🙏 Diezmo", sub: "De " + nombreMeses(pd.diezmo.meses), monto: pd.diezmo.falta }); }
  if (pd.ahorro.falta > 0) { total += pd.ahorro.falta; filas.push({ tipo: "ahorro", t: "🐷 Ahorro", sub: "Pasar a la alcancía · de " + nombreMeses(pd.ahorro.meses), monto: pd.ahorro.falta }); }
  deudas().sort((a, b) => (a.f || "9999").localeCompare(b.f || "9999")).forEach(d => {
    const pagos = pagosDeuda(d.id), pagado = pagos.reduce((a, m) => a + m.monto, 0), falta = d.monto - pagado;
    if (falta <= 0) {
      const ultimo = pagos.map(m => m.f).sort().pop() || hoy;
      const dias = (new Date(hoy) - new Date(ultimo)) / 864e5;
      if (dias <= 7) filas.push({ tipo: "deuda", id: d.id, t: d.n, sub: "Pagado el " + fechaCorta(ultimo), monto: d.monto, hecho: true });
      return;
    }
    total += falta;
    let sub = pagado ? "Abonaste " + plata(pagado) + " de " + plata(d.monto) : "";
    let venc = false;
    if (d.f) { venc = d.f < hoy; sub = (venc ? "Venció el " : d.f === hoy ? "Vence hoy" : "Vence el ") + (d.f === hoy ? "" : fechaCorta(d.f)) + (sub ? " · " + sub : ""); if (d.f === hoy) venc = true; }
    filas.push({ tipo: "deuda", id: d.id, t: d.n, sub, monto: falta, venc });
  });
  const cont = $("pp-lista");
  cont.innerHTML = "";
  filas.forEach(f => {
    const el = document.createElement("div");
    el.className = "pp" + (f.hecho ? " hecho" : "");
    el.innerHTML = `<button class="ck${f.hecho ? " on" : ""}" aria-label="${f.hecho ? "Pagado" : "Marcar como pagado"}">${f.hecho ? "✓" : ""}</button><button class="tx"><b></b><small${f.venc ? ' class="venc"' : ""}></small></button><span class="m">${plata(f.monto)}</span>`;
    el.querySelector("b").textContent = f.t;
    el.querySelector("small").textContent = f.sub;
    if (!f.sub) el.querySelector("small").remove();
    el.querySelector(".ck").addEventListener("click", () => { if (!f.hecho) pagar(f); });
    el.querySelector(".tx").addEventListener("click", () => { if (f.tipo === "deuda") abrirDeuda(f.id); else pagar(f); });
    cont.appendChild(el);
  });
  if (!filas.length) cont.innerHTML = '<p class="vacio-mini">Nada pendiente. Si alguien paga algo por ti, anótalo aquí con «+ Agregar».</p>';
  $("s-despues").hidden = !total;
  $("s-despues").textContent = "Después de pagar lo pendiente: " + plata(s.banco - total);
}

function pintar() {
  const [y, mm] = mesSel.split("-").map(Number);
  $("mes-tit").textContent = MESES[mm - 1] + (y !== new Date().getFullYear() ? " " + y : "");
  const s = saldos();
  $("s-banco").textContent = plata(s.banco);
  $("s-alcancia").textContent = plata(s.alcancia);
  $("s-beca").textContent = plata(s.beca);
  const r = resumenMes(mesSel);
  $("m-ing").textContent = plata(r.ing);
  $("m-gas").textContent = plata(r.gas);
  $("m-sal").textContent = plata(r.ing - r.gas);
  $("m-sal").className = r.ing - r.gas >= 0 ? "verde" : "";
  $("m-alcancia").hidden = !r.retiros;
  $("m-alcancia").textContent = "Sacaste " + plata(r.retiros) + " de la alcancía este mes.";
  pintarPorPagar(s);
  // gastos por categoría
  const lista = Object.entries(r.porCat).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...lista.map(x => x[1]), ...cats("gasto").map(c => c.tope || 0));
  const conTope = cats("gasto").filter(c => c.tope && !r.porCat[c.id]);
  $("por-cat").innerHTML = lista.concat(conTope.map(c => [c.id, 0])).map(([id, monto]) => {
    const c = cat(id) || { n: "Sin categoría", e: "•", c: 0 };
    let tope = "";
    if (c.tope) {
      const p = monto / c.tope;
      tope = `<span class="tope${p >= 0.8 ? " alerta" : ""}">${p >= 1 ? "Te pasaste del tope (" + plata(c.tope) + ")" : p >= 0.8 ? "Vas en el " + Math.round(p * 100) + "% de tu tope (" + plata(c.tope) + ")" : "Tope " + plata(c.tope)}</span>`;
    }
    return `<div class="cat-fila"><span class="n"><span>${esc(c.e)}</span><span>${esc(c.n)}</span></span><span class="m">${plata(monto)}</span>` +
      `<span class="barra-av"><i style="width:${monto / (c.tope || max) * 100}%;background:${PALETA[c.c || 0]}"></i></span>${tope}</div>`;
  }).join("") || '<p class="vacio-mini">Sin gastos este mes.</p>';
  // metas
  const ms = metas();
  $("metas").innerHTML = ms.map(m => `<button class="meta" data-id="${m.id}"><span class="fila"><span>${esc(m.n)}</span><span>${plata(m.lleva || 0)} / ${plata(m.obj || 0)}${(m.lleva || 0) >= (m.obj || 0) && m.obj ? " ✓" : ""}</span></span>` +
    `<span class="barra-av"><i style="width:${m.obj ? Math.min(100, (m.lleva || 0) / m.obj * 100) : 0}%;background:#bfdccf"></i></span></button>`).join("") ||
    '<p class="vacio-mini">Tu ahorro es general. Si quieres juntar para algo en especial, crea una meta.</p>';
  $("metas").querySelectorAll(".meta").forEach(b => b.addEventListener("click", () => abrirMeta(b.dataset.id)));
  // movimientos del mes
  const delMes = vivos().filter(([, m]) => mesDe(m.f) === mesSel).sort((a, b) => b[1].f.localeCompare(a[1].f) || (b[1].t || 0) - (a[1].t || 0));
  const cont = $("movs");
  cont.innerHTML = "";
  let diaAnt = "";
  delMes.forEach(([id, m]) => {
    if (m.f !== diaAnt) {
      diaAnt = m.f;
      const d = new Date(m.f + "T12:00:00");
      const p = document.createElement("p");
      p.className = "dia-mov";
      p.textContent = m.f === hoyIso() ? "Hoy" : ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][d.getDay()] + " " + d.getDate();
      cont.appendChild(p);
    }
    const c = cat(m.cat);
    let ic = c ? c.e : "•", col = c ? PALETA[c.c || 0] : PALETA[0], tit = m.desc || (c ? c.n : ""), sub = c ? c.n : "", cls = m.tipo === "ingreso" ? "ing" : "";
    let monto = (m.tipo === "ingreso" ? "+ " : m.tipo === "gasto" ? "− " : "") + "$ " + miles(m.monto);
    if (m.tipo === "transf") {
      ic = m.hacia === "alcancia" ? "🐷" : "↩️"; col = "#bfdccf"; cls = "tr";
      tit = m.desc || (m.hacia === "alcancia" ? "A la alcancía" : "Desde la " + CUENTAS[m.cuenta].toLowerCase());
      sub = CUENTAS[m.cuenta] + " → " + CUENTAS[m.hacia];
    } else if (m.tipo === "ajuste") {
      ic = "⚖️"; col = "#bed1e3"; cls = "tr"; tit = "Ajuste de saldo"; sub = CUENTAS[m.cuenta];
      monto = (m.monto >= 0 ? "+ " : "− ") + "$ " + miles(m.monto);
    } else if (m.cuenta !== "banco" && !(c && c.cuenta === m.cuenta)) sub += " · " + CUENTAS[m.cuenta];
    if (m.fijo) sub += " · fijo";
    const b = document.createElement("button");
    b.className = "mov";
    b.innerHTML = `<span class="ic" style="background:color-mix(in srgb, ${col} 40%, transparent)">${esc(ic)}</span><span class="tx"><b></b><small></small></span><span class="monto ${cls}">${monto}</span>`;
    b.querySelector("b").textContent = tit || "Movimiento";
    b.querySelector("small").textContent = sub;
    b.addEventListener("click", () => abrirMov(id));
    cont.appendChild(b);
  });
  if (!delMes.length) cont.innerHTML = '<p class="vacio-mini" style="text-align:center;padding:16px">Sin movimientos este mes. Toca + para agregar uno.</p>';
}

// ==========================================================
//  HOJAS
// ==========================================================
let hojaAbierta = null;
function abrirHoja(id) { if (hojaAbierta) $(hojaAbierta).hidden = true; hojaAbierta = id; $("velo").hidden = false; $(id).hidden = false; $(id).scrollTop = 0; }
function cerrarHoja() { if (hojaAbierta) $(hojaAbierta).hidden = true; hojaAbierta = null; $("velo").hidden = true; pintar(); }
$("velo").addEventListener("click", cerrarHoja);
function formatearMonto(el) {
  el.addEventListener("input", () => {
    const n = aNumero(el.value);
    el.value = n ? miles(n) : "";
    if (el === $("hm-monto")) pintarReparto();
  });
}
["hm-monto", "hc-saldo", "hme-obj", "hme-lleva", "hca-tope"].forEach(id => formatearMonto($(id)));

// ---------- Movimiento ----------
let movEditado = null, tipoSel = "gasto", catSel = "";
const ultimaCat = leer("miDiario.fin.ultimaCat", { gasto: "comida", ingreso: "trabajo" });
function opcionesCuenta(sel, lista, valor) {
  sel.innerHTML = lista.map(k => `<option value="${k}">${CUENTAS[k]}</option>`).join("");
  sel.value = lista.includes(valor) ? valor : lista[0];
}
function pintarTipo() {
  document.querySelectorAll("#hm-tipo button").forEach(b => b.classList.toggle("activo", b.dataset.t === tipoSel));
  const tr = tipoSel === "transf";
  $("hm-cats").hidden = tr;
  $("hm-lbl-hacia").hidden = !tr;
  $("hm-lbl-cuenta").firstChild.textContent = tr ? "Desde" : "Cuenta";
  $("hm-fila-sinda").hidden = tipoSel !== "ingreso";
  if (tr) {
    opcionesCuenta($("hm-cuenta"), ["banco", "alcancia"], $("hm-cuenta").value);
    opcionesCuenta($("hm-hacia"), ["alcancia", "banco"].filter(k => k !== $("hm-cuenta").value), $("hm-hacia").value);
  } else opcionesCuenta($("hm-cuenta"), ["banco", "alcancia", "beca"], $("hm-cuenta").value);
  pintarCats();
  pintarReparto();
}
function pintarCats() {
  const cont = $("hm-cats");
  cont.innerHTML = "";
  let lista = cats(tipoSel);
  if (tipoSel === "gasto" && $("hm-cuenta").value === "beca") lista = lista.filter(c => c.id === "comida" || c.id === catSel);
  if (!lista.some(c => c.id === catSel)) catSel = (lista.find(c => c.id === ultimaCat[tipoSel]) || lista[0] || {}).id || "";
  lista.forEach(c => {
    const b = document.createElement("button");
    b.textContent = c.e + " " + c.n;
    b.className = c.id === catSel ? "activo" : "";
    b.style.background = c.id === catSel ? `color-mix(in srgb, ${PALETA[c.c || 0]} 45%, var(--r-bg))` : "";
    b.addEventListener("click", () => {
      catSel = c.id;
      if (c.cuenta) $("hm-cuenta").value = c.cuenta;   // la beca de alimentación llega a su tarjeta
      pintarCats(); pintarReparto();
    });
    cont.appendChild(b);
  });
}
function pintarReparto() {
  const m = { tipo: tipoSel, monto: aNumero($("hm-monto").value), cat: catSel, cuenta: $("hm-cuenta").value, sinDA: $("hm-sinda").checked };
  const p = m.monto ? reparto(m) : null;
  $("hm-reparto").innerHTML = p ? `<div><span>🙏 Diezmo · ${ajustes().diezmo}%</span><span>${plata(p.diezmo)}</span></div>` +
    `<div><span>🐷 Ahorro · ${ajustes().ahorro}% de lo que queda</span><span>${plata(p.ahorro)}</span></div><div><span>Te queda para usar</span><span class="verde">${plata(p.queda)}</span></div>` : "";
}
document.querySelectorAll("#hm-tipo button").forEach(b => b.addEventListener("click", () => { tipoSel = b.dataset.t; pintarTipo(); }));
$("hm-cuenta").addEventListener("change", () => { if (tipoSel === "transf") opcionesCuenta($("hm-hacia"), ["alcancia", "banco"].filter(k => k !== $("hm-cuenta").value), ""); pintarCats(); pintarReparto(); });
$("hm-sinda").addEventListener("change", pintarReparto);

function abrirMov(id, pre) {
  movEditado = id || null;
  const m = id ? movs[id] : Object.assign({ tipo: "gasto", monto: 0, desc: "", cat: "", cuenta: "banco", hacia: "", f: hoyIso(), sinDA: false }, pre || {});
  tipoSel = m.tipo === "ajuste" ? "gasto" : m.tipo;
  catSel = m.cat || "";
  $("hm-monto").value = m.monto ? miles(m.monto) : "";
  $("hm-desc").value = m.desc || "";
  $("hm-fecha").value = m.f;
  $("hm-sinda").checked = !!m.sinDA;
  const f = m.fijo && config["fijo:" + m.fijo];
  $("hm-fijo").checked = !!(f && !f.borrado);
  $("hm-cuenta").innerHTML = ""; $("hm-hacia").innerHTML = "";
  opcionesCuenta($("hm-cuenta"), ["banco", "alcancia", "beca"], m.cuenta);
  opcionesCuenta($("hm-hacia"), ["alcancia", "banco"], m.hacia);
  $("hm-error").hidden = true;
  $("hm-borrar").style.visibility = id ? "visible" : "hidden";
  pintarTipo();
  if (tipoSel === "transf") $("hm-hacia").value = m.hacia || ($("hm-cuenta").value === "banco" ? "alcancia" : "banco");
  if (m.tipo === "ajuste") { aviso("Los ajustes de saldo se cambian desde la cuenta"); return; }
  abrirHoja("hoja-mov");
  if (!id) setTimeout(() => $("hm-monto").focus(), 200);
}
$("btn-nuevo").addEventListener("click", () => abrirMov(null));
$("hm-cancelar").addEventListener("click", cerrarHoja);
$("hm-guardar").addEventListener("click", () => {
  const monto = aNumero($("hm-monto").value);
  const err = (t) => { $("hm-error").textContent = t; $("hm-error").hidden = false; };
  if (!monto) return err("Escribe el monto.");
  if (!$("hm-fecha").value) return err("Elige la fecha.");
  if (tipoSel !== "transf" && !catSel) return err("Elige una categoría.");
  const datos = {
    tipo: tipoSel, monto, desc: $("hm-desc").value.trim(), cat: tipoSel === "transf" ? "" : catSel,
    cuenta: $("hm-cuenta").value, hacia: tipoSel === "transf" ? $("hm-hacia").value : "", f: $("hm-fecha").value,
    sinDA: tipoSel === "ingreso" && $("hm-sinda").checked
  };
  if (tipoSel === "transf" && datos.cuenta === datos.hacia) return err("Elige dos cuentas distintas.");
  const prev = movEditado ? movs[movEditado] : null;
  let id = movEditado;
  // ¿se repite cada mes?
  let fijoId = prev && prev.fijo ? prev.fijo : "";
  if ($("hm-fijo").checked) {
    if (!fijoId) fijoId = nuevoId("f");
    cambiarConfig("fijo:" + fijoId, { tipo: datos.tipo, monto, desc: datos.desc, cat: datos.cat, cuenta: datos.cuenta, hacia: datos.hacia, sinDA: datos.sinDA,
      dia: Number(datos.f.slice(8, 10)), desde: mesDe(datos.f) });
    if (!id) id = fijoId + "-" + mesDe(datos.f);
  } else if (fijoId && config["fijo:" + fijoId] && !config["fijo:" + fijoId].borrado) {
    cambiarConfig("fijo:" + fijoId, null);   // deja de repetirse (los meses anteriores quedan)
    aviso("Ya no se repetirá cada mes");
  }
  if (fijoId) datos.fijo = fijoId;
  if (prev && prev.deuda) datos.deuda = prev.deuda;
  if (!id) id = nuevoId("m");
  cambiarMov(id, datos);
  if (datos.cat) { ultimaCat[tipoSel] = datos.cat; guardarLS("miDiario.fin.ultimaCat", ultimaCat); }
  if (!movEditado) aviso(tipoSel === "transf" ? "Transferencia anotada" : tipoSel === "ingreso" ? "Ingreso anotado" : "Gasto anotado");
  if (mesDe(datos.f) !== mesSel) mesSel = mesDe(datos.f);
  cerrarHoja();
});
$("hm-borrar").addEventListener("click", () => {
  if (!movEditado || !confirm("¿Eliminar este movimiento?")) return;
  cambiarMov(movEditado, null);
  aviso("Movimiento eliminado");
  cerrarHoja();
});
// ---------- Por pagar ----------
let pagoSel = null;
function pagar(f) {
  if (f.tipo === "diezmo") {
    // el diezmo se paga siempre completo
    if (!confirm("¿Diste el diezmo de " + plata(f.monto) + "?")) return;
    cambiarMov(nuevoId("m"), { tipo: "gasto", monto: f.monto, desc: "Diezmo", cat: "diezmo", cuenta: "banco", hacia: "", f: hoyIso(), sinDA: false });
    aviso("Diezmo anotado");
    pintar();
    return;
  }
  pagoSel = f;
  $("hp-tit").textContent = f.tipo === "ahorro" ? "Pasar a la alcancía" : f.t;
  $("hp-sub").textContent = "Te falta " + plata(f.monto) + ". Puedes abonar una parte.";
  $("hp-monto").value = miles(f.monto);
  $("hp-fecha").value = hoyIso();
  $("hp-guardar").textContent = f.tipo === "ahorro" ? "Pasar" : "Pagar";
  abrirHoja("hoja-pagar");
}
formatearMonto($("hp-monto"));
$("hp-monto").addEventListener("input", () => {
  const n = aNumero($("hp-monto").value);
  if (pagoSel && pagoSel.tipo !== "ahorro") $("hp-guardar").textContent = n && n < pagoSel.monto ? "Abonar" : "Pagar";
});
$("hp-cancelar").addEventListener("click", cerrarHoja);
$("hp-guardar").addEventListener("click", () => {
  const f = pagoSel, n = aNumero($("hp-monto").value), fecha = $("hp-fecha").value || hoyIso();
  if (!f || !n) { aviso("Escribe el monto"); return; }
  if (f.tipo === "ahorro") {
    cambiarMov(nuevoId("m"), { tipo: "transf", monto: n, desc: "", cat: "", cuenta: "banco", hacia: "alcancia", f: fecha, sinDA: false });
    aviso("Pasaste " + plata(n) + " a la alcancía");
  } else {
    const d = config["deuda:" + f.id];
    cambiarMov(nuevoId("m"), { tipo: "gasto", monto: n, desc: d.n, cat: d.cat || "otros", cuenta: "banco", hacia: "", f: fecha, sinDA: false, deuda: f.id });
    aviso(n < f.monto ? "Abono anotado" : "¡Pagado!");
  }
  cerrarHoja();
});

let deudaSel = null, catDeuda = "otros";
function pintarCatsDeuda() {
  const cont = $("hd-cats");
  cont.innerHTML = "";
  cats("gasto").filter(c => c.id !== "diezmo").forEach(c => {
    const b = document.createElement("button");
    b.textContent = c.e + " " + c.n;
    b.className = c.id === catDeuda ? "activo" : "";
    b.style.background = c.id === catDeuda ? `color-mix(in srgb, ${PALETA[c.c || 0]} 45%, var(--r-bg))` : "";
    b.addEventListener("click", () => { catDeuda = c.id; pintarCatsDeuda(); });
    cont.appendChild(b);
  });
}
function abrirDeuda(id) {
  deudaSel = id;
  const d = id ? config["deuda:" + id] : {};
  $("hd-tit").textContent = id ? "Por pagar" : "Nueva cuenta por pagar";
  $("hd-n").value = d.n || "";
  $("hd-monto").value = d.monto ? miles(d.monto) : "";
  $("hd-fecha").value = d.f || "";
  catDeuda = d.cat || "otros";
  const pagos = id ? pagosDeuda(id) : [];
  $("hd-abonos").hidden = !pagos.length;
  $("hd-abonos").textContent = "Pagos: " + pagos.sort((a, b) => a.f.localeCompare(b.f)).map(m => plata(m.monto) + " el " + fechaCorta(m.f)).join(" · ") + ". Para corregir uno, búscalo en Movimientos.";
  $("hd-borrar").style.visibility = id ? "visible" : "hidden";
  pintarCatsDeuda();
  abrirHoja("hoja-deuda");
  if (!id) setTimeout(() => $("hd-n").focus(), 200);
}
formatearMonto($("hd-monto"));
$("btn-deuda").addEventListener("click", () => abrirDeuda(null));
$("hd-cancelar").addEventListener("click", cerrarHoja);
$("hd-guardar").addEventListener("click", () => {
  const n = $("hd-n").value.trim(), monto = aNumero($("hd-monto").value);
  if (!n) { aviso("Escribe qué es"); return; }
  if (!monto) { aviso("Escribe el monto"); return; }
  const prev = deudaSel ? config["deuda:" + deudaSel] : {};
  cambiarConfig("deuda:" + (deudaSel || nuevoId("d")), { n, monto, cat: catDeuda, f: $("hd-fecha").value || "", desde: prev.desde || hoyIso() });
  cerrarHoja();
});
$("hd-borrar").addEventListener("click", () => {
  if (!deudaSel || !confirm("¿Eliminar esta cuenta por pagar? Los pagos que ya anotaste se mantienen en Movimientos.")) return;
  cambiarConfig("deuda:" + deudaSel, null);
  cerrarHoja();
});

// ---------- Cuenta: ajustar saldo ----------
let cuentaSel = null;
function abrirCuenta(k) {
  cuentaSel = k;
  $("hc-tit").textContent = CUENTAS[k] + " · " + plata(saldos()[k]);
  $("hc-saldo").value = miles(saldos()[k]);
  abrirHoja("hoja-cuenta");
}
$("c-banco").addEventListener("click", () => abrirCuenta("banco"));
$("c-alcancia").addEventListener("click", () => abrirCuenta("alcancia"));
$("c-beca").addEventListener("click", () => abrirCuenta("beca"));
$("hc-cancelar").addEventListener("click", cerrarHoja);
$("hc-guardar").addEventListener("click", () => {
  const real = aNumero($("hc-saldo").value) * (String($("hc-saldo").value).trim().startsWith("-") ? -1 : 1);
  const dif = real - saldos()[cuentaSel];
  if (!dif) { cerrarHoja(); return; }
  cambiarMov(nuevoId("a"), { tipo: "ajuste", monto: dif, cuenta: cuentaSel, f: hoyIso(), desc: "", cat: "" });
  aviso("Saldo ajustado");
  cerrarHoja();
});

// ---------- Metas ----------
let metaSel = null;
function abrirMeta(id) {
  metaSel = id;
  const m = id ? config["meta:" + id] : {};
  $("hme-tit").textContent = id ? "Editar meta" : "Nueva meta";
  $("hme-n").value = m.n || "";
  $("hme-obj").value = m.obj ? miles(m.obj) : "";
  $("hme-lleva").value = m.lleva ? miles(m.lleva) : "";
  $("hme-borrar").style.visibility = id ? "visible" : "hidden";
  abrirHoja("hoja-meta");
}
$("btn-meta").addEventListener("click", () => abrirMeta(null));
$("hme-cancelar").addEventListener("click", cerrarHoja);
$("hme-guardar").addEventListener("click", () => {
  const n = $("hme-n").value.trim();
  if (!n) { aviso("Ponle un nombre a la meta"); return; }
  cambiarConfig("meta:" + (metaSel || nuevoId("t")), { n, obj: aNumero($("hme-obj").value), lleva: aNumero($("hme-lleva").value) });
  cerrarHoja();
});
$("hme-borrar").addEventListener("click", () => { if (metaSel && confirm("¿Eliminar esta meta?")) { cambiarConfig("meta:" + metaSel, null); cerrarHoja(); } });

// ---------- Ajustes ----------
function pintarAjustes() {
  const a = ajustes();
  $("aj-diezmo").value = a.diezmo;
  $("aj-ahorro").value = a.ahorro;
  const fs = fijos();
  $("aj-fijos").innerHTML = fs.length ? "" : '<p class="vacio-mini">Al anotar un movimiento, marca «Se repite cada mes» y aparecerá aquí.</p>';
  fs.forEach(f => {
    const c = cat(f.cat);
    const b = document.createElement("button");
    b.innerHTML = `<span>${esc(f.tipo === "transf" ? "🐷" : c ? c.e : "•")}</span><span></span><small></small>`;
    b.children[1].textContent = f.desc || (c ? c.n : "Transferencia");
    b.children[2].textContent = (f.tipo === "ingreso" ? "+ " : "") + plata(f.monto) + " · día " + f.dia;
    b.addEventListener("click", () => { if (confirm("¿Dejar de repetir «" + (f.desc || (c ? c.n : "")) + "» cada mes? Lo ya anotado se mantiene.")) { cambiarConfig("fijo:" + f.id, null); pintarAjustes(); } });
    $("aj-fijos").appendChild(b);
  });
  $("aj-cats").innerHTML = "";
  ["gasto", "ingreso"].forEach(tipo => cats(tipo).forEach(c => {
    const b = document.createElement("button");
    b.innerHTML = `<span class="punto" style="background:${PALETA[c.c || 0]}"></span><span>${esc(c.e)} </span><span></span><small></small>`;
    b.children[2].textContent = c.n;
    b.children[3].textContent = tipo === "ingreso" ? "Ingreso" + (c.sinDA ? " · sin diezmo" : "") : c.tope ? "Tope " + plata(c.tope) : "";
    b.addEventListener("click", () => abrirCat(c.id));
    $("aj-cats").appendChild(b);
  }));
}
$("btn-ajustes").addEventListener("click", () => { pintarAjustes(); abrirHoja("hoja-ajustes"); });
$("aj-listo").addEventListener("click", cerrarHoja);
["aj-diezmo", "aj-ahorro"].forEach(id => $(id).addEventListener("change", () => {
  const d = Number($("aj-diezmo").value), a = Number($("aj-ahorro").value);
  if (!(d >= 0 && d <= 100 && a >= 0 && a <= 100)) { aviso("Los porcentajes van de 0 a 100"); return; }
  cambiarConfig("ajustes", { diezmo: d, ahorro: a });
}));

// ---------- Categoría ----------
let catEditada = null, colorCat = 0, tipoCat = "gasto";
function abrirCat(id, tipo) {
  catEditada = id;
  const c = id ? cat(id) : { n: "", e: "", c: 0, tipo: tipo || "gasto", tope: 0, sinDA: false };
  tipoCat = c.tipo;
  colorCat = c.c || 0;
  $("hca-tit").textContent = id ? "Editar categoría" : "Nueva categoría";
  $("hca-e").value = c.e || "";
  $("hca-n").value = c.n || "";
  $("hca-tope").value = c.tope ? miles(c.tope) : "";
  $("hca-sinda").checked = !!c.sinDA;
  $("hca-fila-tope").hidden = tipoCat !== "gasto";
  $("hca-fila-sinda").hidden = tipoCat !== "ingreso";
  $("hca-borrar").style.visibility = id && id !== "diezmo" ? "visible" : "hidden";
  pintarColoresCat();
  abrirHoja("hoja-cat");
}
function pintarColoresCat() {
  $("hca-colores").innerHTML = PALETA.map((c, i) => `<button data-c="${i}" class="${i === colorCat ? "activo" : ""}" style="background:${c}"></button>`).join("");
  $("hca-colores").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { colorCat = Number(b.dataset.c); pintarColoresCat(); }));
}
$("aj-nueva-cat").addEventListener("click", () => {
  const ing = confirm("¿Es una categoría de ingresos?\n\nAceptar = ingreso · Cancelar = gasto");
  abrirCat(null, ing ? "ingreso" : "gasto");
});
$("hca-cancelar").addEventListener("click", () => { pintarAjustes(); abrirHoja("hoja-ajustes"); });
$("hca-guardar").addEventListener("click", () => {
  const n = $("hca-n").value.trim();
  if (!n) { aviso("Ponle un nombre"); return; }
  let id = catEditada;
  if (!id) {
    id = n.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cat";
    if (config["cat:" + id] && !config["cat:" + id].borrado) id += "-" + Date.now().toString(36).slice(-3);
  }
  const prev = cat(id) || {};
  cambiarConfig("cat:" + id, Object.assign({}, prev, { n, e: $("hca-e").value.trim() || "•", c: colorCat, tipo: tipoCat, tope: aNumero($("hca-tope").value), sinDA: $("hca-sinda").checked }));
  delete config["cat:" + id].id;
  guardarTodo();
  pintarAjustes();
  abrirHoja("hoja-ajustes");
});
$("hca-borrar").addEventListener("click", () => {
  if (!catEditada || !confirm("¿Eliminar la categoría? Los movimientos que la usan quedan como «Sin categoría».")) return;
  cambiarConfig("cat:" + catEditada, null);
  pintarAjustes();
  abrirHoja("hoja-ajustes");
});

// ==========================================================
//  SINCRONIZAR
// ==========================================================
let tSync = null, enCurso = false, otraVez = false;
function programarSync(ms) { $("estado-sync").className = "estado-sync pendiente"; if (!Nube.activa()) return; clearTimeout(tSync); tSync = setTimeout(sincronizar, ms == null ? 1500 : ms); }
async function sincronizar() {
  if (!Nube.activa() || !Nube.claveGuardada()) return;
  if (enCurso) { otraVez = true; return; }
  enCurso = true;
  const envM = {}, envC = {};
  pend.movs.forEach(id => { if (movs[id]) envM[id] = movs[id]; });
  pend.config.forEach(id => { if (config[id]) envC[id] = config[id]; });
  const tEnviados = JSON.stringify([envM, envC]);
  try {
    const r = await Nube.llamar("finanzas.sincronizar", { movs: envM, config: envC });
    const mezclar = (local, remoto) => { const out = Object.assign({}, remoto); Object.keys(local).forEach(id => { if (!out[id] || (local[id].t || 0) > (out[id].t || 0)) out[id] = local[id]; }); return out; };
    movs = mezclar(movs, r.movs || {});
    config = mezclar(config, r.config || {});
    // quita de pendientes lo que se subió sin cambios entre medio
    const [m0, c0] = JSON.parse(tEnviados);
    pend.movs = pend.movs.filter(id => !m0[id] || (movs[id] && movs[id].t !== m0[id].t));
    pend.config = pend.config.filter(id => !c0[id] || (config[id] && config[id].t !== c0[id].t));
    guardarTodo();
    if (!pend.movs.length && !pend.config.length) $("estado-sync").className = "estado-sync";
    if (crearFijos()) { /* los fijos de este mes se suben en la próxima vuelta */ }
    if (!hojaAbierta) pintar();
  } catch (e) {
    if (e && /desconocida/i.test(e.message)) aviso("Falta actualizar el script de Google", 4000);
  } finally {
    enCurso = false;
    if (otraVez || pend.movs.length || pend.config.length) { otraVez = false; if (pend.movs.length || pend.config.length) programarSync(3000); }
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) sincronizar(); });

crearFijos();
pintar();
sincronizar();
