// ===== Mi Diario — editor de planes (escritorio) =====
const $ = (id) => document.getElementById(id);
const CLAVE_EDITOR = "miDiario.editor.clave";

let clave = "";
let parrafosDoc = null;    // párrafos leídos del Doc (para volver a dividir)
let plan = null;           // plan en edición
let sinGuardar = false;

// ---------- Clave ----------
function claveInicial() {
  try {
    const ses = JSON.parse(localStorage.getItem("miDiario.sesion"));
    if (ses && ses.clave) return ses.clave;
  } catch (e) {}
  try { return localStorage.getItem(CLAVE_EDITOR) || ""; } catch (e) { return ""; }
}
const llamar = (accion, datos) => Nube.llamar(accion, datos, clave);

async function conectar(c) {
  $("clave-error").hidden = true;
  try {
    await Nube.llamar("ping", {}, c);
    clave = c;
    try { localStorage.setItem(CLAVE_EDITOR, c); } catch (e) {}
    $("sec-clave").hidden = true;
    $("zona").hidden = false;
    cargarLista();
  } catch (e) {
    $("sec-clave").hidden = false;
    $("clave-error").textContent = e.message;
    $("clave-error").hidden = !c;
  }
}
$("btn-clave").addEventListener("click", () => conectar($("clave").value.trim()));
$("clave").addEventListener("keydown", e => { if (e.key === "Enter") conectar($("clave").value.trim()); });

// ---------- Lista de planes ----------
async function cargarLista() {
  const cont = $("lista-planes");
  cont.innerHTML = '<p class="suave">Cargando…</p>';
  try {
    const planes = await llamar("planes.listar");
    cont.innerHTML = "";
    if (!planes.length) { cont.innerHTML = '<p class="suave">Todavía no tienes planes. Crea el primero desde un Google Doc.</p>'; return; }
    planes.sort((a, b) => b.actualizado - a.actualizado).forEach(p => {
      const f = document.createElement("div");
      f.className = "plan-fila";
      f.innerHTML = '<span class="nombre"></span><span class="estado-plan"></span><span class="datos"></span><button class="btn mini">Editar</button><button class="btn mini peligro">Eliminar</button>';
      f.querySelector(".nombre").textContent = p.nombre;
      const ep = f.querySelector(".estado-plan");
      ep.className = "estado-plan " + (p.publicado ? "publicado" : "borrador");
      ep.textContent = p.publicado ? "Publicado" : "Borrador";
      f.querySelector(".datos").textContent = `${p.mensajes} mensajes · ${p.dias} días · ${new Date(p.actualizado).toLocaleDateString("es-CL")}`;
      const [bEd, bEl] = f.querySelectorAll("button");
      bEd.addEventListener("click", () => editarExistente(p.id, bEd));
      bEl.addEventListener("click", () => eliminar(p, bEl));
      cont.appendChild(f);
    });
  } catch (e) {
    cont.innerHTML = '<p class="error"></p>';
    cont.firstChild.textContent = e.message;
  }
}
$("btn-recargar").addEventListener("click", cargarLista);

async function editarExistente(id, boton) {
  if (sinGuardar && !confirm("Tienes cambios sin guardar en el plan abierto. ¿Descartarlos?")) return;
  boton.disabled = true; boton.textContent = "Abriendo…";
  try {
    plan = await llamar("planes.obtener", { id });
    parrafosDoc = null;
    mostrarPlan(false);
  } catch (e) { alert(e.message); }
  boton.disabled = false; boton.textContent = "Editar";
}

async function eliminar(p, boton) {
  if (!confirm(`¿Eliminar el plan «${p.nombre}»? El archivo queda en la papelera de tu Drive por 30 días.`)) return;
  boton.disabled = true;
  try {
    await llamar("planes.eliminar", { id: p.id });
    if (plan && plan.id === p.id) cerrarPlan();
    cargarLista();
  } catch (e) { alert(e.message); boton.disabled = false; }
}

// ---------- Leer un Doc ----------
$("btn-leer").addEventListener("click", async () => {
  const enlace = $("enlace-doc").value.trim();
  if (!enlace) return;
  if (sinGuardar && !confirm("Tienes cambios sin guardar en el plan abierto. ¿Descartarlos?")) return;
  const est = $("leer-estado");
  est.hidden = false; est.className = "suave"; est.textContent = "Leyendo el documento… (si es largo puede tardar un poco)";
  $("btn-leer").disabled = true;
  try {
    const doc = await llamar("docs.leer", { enlace });
    parrafosDoc = doc.parrafos;
    const titulos = parrafosDoc.filter(([n]) => n > 0).length;
    est.textContent = `«${doc.titulo}»: ${parrafosDoc.length} párrafos, ${titulos} títulos.` +
      (parrafosDoc.some(([n]) => n === 1) ? "" : " No encontré ningún Título 1: todo quedará como un solo mensaje.");
    const unidad = +document.querySelector('input[name="unidad"]:checked').value;
    plan = Planes.armarPlan(parrafosDoc, unidad, doc.titulo, { doc: doc.id, titulo: doc.titulo });
    plan.publicado = false;
    mostrarPlan(true);
  } catch (e) {
    est.className = "error"; est.textContent = e.message;
  }
  $("btn-leer").disabled = false;
});

document.querySelectorAll('input[name="unidad"]').forEach(r => r.addEventListener("change", () => {
  if (!parrafosDoc || !plan) return;
  const nombre = plan.nombre, id = plan.id;
  const publicado = plan.publicado;
  plan = Planes.armarPlan(parrafosDoc, +r.value, nombre, plan.origen);
  plan.id = id; plan.publicado = publicado;
  marcarCambio();
  pintarGrupos();
}));

// ---------- Vista previa y edición ----------
function mostrarPlan(esNuevo) {
  $("sec-plan").hidden = false;
  $("barra-guardar").hidden = false;
  $("plan-encabezado").textContent = esNuevo ? "Vista previa del plan nuevo" : "Editando plan";
  $("campo-unidad").hidden = !parrafosDoc;
  $("plan-nombre").value = plan.nombre;
  if (plan.unidad) { const r = document.querySelector(`input[name="unidad"][value="${plan.unidad}"]`); if (r) r.checked = true; }
  sinGuardar = esNuevo;
  rotularPublicar();
  $("guardar-estado").textContent = esNuevo ? "Plan sin guardar" : "";
  pintarGrupos();
  $("sec-plan").scrollIntoView({ behavior: "smooth", block: "start" });
}
function cerrarPlan() {
  plan = null; parrafosDoc = null; sinGuardar = false;
  $("sec-plan").hidden = true; $("barra-guardar").hidden = true;
}
function marcarCambio() { sinGuardar = true; $("guardar-estado").textContent = "Cambios sin guardar"; actualizarResumen(); }
function actualizarResumen() {
  const dias = plan.grupos.reduce((n, g) => n + g.dias.length, 0);
  $("plan-resumen").textContent = `${plan.grupos.length} mensajes · ${dias} días`;
}
$("plan-nombre").addEventListener("input", e => { plan.nombre = e.target.value; marcarCambio(); });

function estadoLectura(el, texto) {
  if (!texto.trim()) { el.className = "lect-estado"; el.textContent = "Sin lectura"; return; }
  const r = Refs.parse(texto);
  if (r.errores.length) { el.className = "lect-estado mal"; el.textContent = "No entiendo: " + r.errores.join(", "); }
  else { el.className = "lect-estado ok"; el.textContent = "✓ " + r.refs.map(Refs.formato).join(" · "); }
}

function pintarGrupos() {
  actualizarResumen();
  const abiertos = new Set([...document.querySelectorAll(".grupo.abierto")].map(g => g.dataset.id));
  const cont = $("grupos");
  cont.innerHTML = "";
  let n = 0;
  plan.grupos.forEach((g, gi) => {
    const el = document.createElement("div");
    el.className = "grupo" + (abiertos.has(g.id) || (gi === 0 && !abiertos.size) ? " abierto" : "");
    el.dataset.id = g.id;
    el.innerHTML = `
      <div class="grupo-cab">
        <div><span class="flecha">▸</span> <span class="titulo"></span> <span class="suave chica"></span></div>
        <div><input class="lect" type="text" placeholder="Lectura bíblica del mensaje (ej.: Mr. 1:1-8)"><div class="lect-estado"></div></div>
        <span></span>
      </div>
      <div class="dias"></div>`;
    el.querySelector(".titulo").textContent = g.titulo;
    el.querySelector(".grupo-cab .chica").textContent = `· ${g.dias.length} día${g.dias.length > 1 ? "s" : ""}`;
    const lect = el.querySelector(".lect"), lectEst = el.querySelector(".lect-estado");
    lect.value = g.lecturas || "";
    estadoLectura(lectEst, lect.value);
    lect.addEventListener("click", e => e.stopPropagation());
    lect.addEventListener("input", () => { g.lecturas = lect.value; estadoLectura(lectEst, lect.value); marcarCambio(); });
    el.querySelector(".grupo-cab").addEventListener("click", () => el.classList.toggle("abierto"));

    const dias = el.querySelector(".dias");
    g.dias.forEach((d, di) => {
      n++;
      dias.appendChild(filaDia(g, d, di, n));
    });
    cont.appendChild(el);
  });
}

function filaDia(g, d, di, n) {
  const el = document.createElement("div");
  el.className = "dia";
  el.innerHTML = `
    <div class="dia-fila">
      <span class="dia-num"></span>
      <div class="dia-titulo"><input type="text"><div class="dia-sec"></div></div>
      <div class="dia-acc">
        <span class="dia-min"></span>
        <button class="btn mini b-ver">Texto</button>
        <button class="btn mini b-tareas"></button>
        <button class="btn mini b-unir" title="Une este día con el siguiente">Unir ↓</button>
      </div>
    </div>
    <div class="dia-extra" hidden></div>`;
  el.querySelector(".dia-num").textContent = n;
  const inp = el.querySelector(".dia-titulo input");
  inp.value = d.titulo;
  inp.addEventListener("input", () => { d.titulo = inp.value; marcarCambio(); });
  el.querySelector(".dia-sec").textContent = d.seccion && d.seccion !== d.titulo ? d.seccion : "";
  el.querySelector(".dia-min").textContent = `~${Planes.minutos(d.bloques)} min`;
  const bT = el.querySelector(".b-tareas");
  const rotular = () => { bT.textContent = `Tareas (${(d.tareas || []).length})`; };
  rotular();
  const bU = el.querySelector(".b-unir");
  if (di === g.dias.length - 1) bU.hidden = true;
  bU.addEventListener("click", () => { Planes.unirDias(g, di); marcarCambio(); pintarGrupos(); });

  const extra = el.querySelector(".dia-extra");
  let modo = null;
  function abrirExtra(cual) {
    if (modo === cual) { extra.hidden = true; modo = null; return; }
    modo = cual; extra.hidden = false; extra.innerHTML = "";
    if (cual === "texto") {
      const prev = document.createElement("div");
      prev.className = "texto-previa";
      d.bloques.forEach(([nivel, t]) => {
        const e = document.createElement(nivel === 2 ? "h3" : nivel === 3 ? "h4" : "p");
        e.textContent = t;
        prev.appendChild(e);
      });
      extra.appendChild(prev);
    } else {
      extra.innerHTML = `
        <label>Tareas de este día (una por línea)<textarea class="t-tareas" placeholder="Ej.: Anotar qué dice el pasaje sobre Juan el Bautista"></textarea></label>
        <label>Lectura propia de este día (opcional, reemplaza la del mensaje)<input class="t-lect" type="text" placeholder="Ej.: Mr. 1:4-8"><div class="lect-estado"></div></label>`;
      const ta = extra.querySelector(".t-tareas");
      ta.value = (d.tareas || []).join("\n");
      ta.addEventListener("input", () => {
        d.tareas = ta.value.split("\n").map(x => x.trim()).filter(Boolean);
        rotular(); marcarCambio();
      });
      const li = extra.querySelector(".t-lect"), le = extra.querySelector(".lect-estado");
      li.value = d.lecturas || "";
      estadoLectura(le, li.value);
      li.addEventListener("input", () => {
        d.lecturas = li.value.trim() || undefined;
        estadoLectura(le, li.value); marcarCambio();
      });
      ta.focus();
    }
  }
  el.querySelector(".b-ver").addEventListener("click", () => abrirExtra("texto"));
  bT.addEventListener("click", () => abrirExtra("tareas"));
  return el;
}

$("btn-tarea-todas").addEventListener("click", () => {
  const t = $("tarea-todas").value.trim();
  if (!t || !plan) return;
  plan.grupos.forEach(g => g.dias.forEach(d => { d.tareas = (d.tareas || []).concat([t]); }));
  $("tarea-todas").value = "";
  marcarCambio(); pintarGrupos();
});

// ---------- Guardar y publicar ----------
function rotularPublicar() {
  if (!plan) return;
  $("btn-publicar").textContent = plan.publicado ? "Actualizar en la app" : "Publicar en la app";
  $("btn-guardar").textContent = plan.publicado ? "Pasar a borrador" : "Guardar borrador";
}
async function guardar(publicar) {
  if (!plan.nombre.trim()) { alert("Ponle un nombre al plan."); return false; }
  const malas = plan.grupos.filter(g => g.lecturas && Refs.parse(g.lecturas).errores.length);
  if (malas.length && !confirm(`Hay ${malas.length} lectura(s) que no entiendo (marcadas en rojo). ¿Guardar igual?`)) return false;
  const antes = plan.publicado;
  plan.publicado = publicar;
  $("btn-guardar").disabled = $("btn-publicar").disabled = true;
  $("guardar-estado").textContent = "Guardando en tu Drive…";
  try {
    await llamar("planes.guardar", { plan });
    sinGuardar = false;
    $("guardar-estado").textContent = publicar ? "✓ Publicado. Ya aparece en el celular." : "✓ Borrador guardado. No aparece en el celular hasta que lo publiques.";
    $("plan-encabezado").textContent = "Editando plan";
    cargarLista();
  } catch (e) {
    plan.publicado = antes;
    $("guardar-estado").textContent = "No se pudo guardar: " + e.message;
  }
  $("btn-guardar").disabled = $("btn-publicar").disabled = false;
  rotularPublicar();
  return true;
}
$("btn-guardar").addEventListener("click", () => { if (plan) guardar(false); });

// Antes de publicar se muestra el orden completo para confirmarlo
$("btn-publicar").addEventListener("click", () => {
  if (!plan) return;
  const ol = $("orden-lista");
  ol.innerHTML = "";
  let n = 0;
  plan.grupos.forEach(g => {
    const li = document.createElement("li");
    li.className = "o-grupo";
    li.innerHTML = "<div></div><span></span>";
    li.firstChild.textContent = g.titulo;
    const lect = Refs.parse(g.lecturas || "").refs.map(Refs.formato).join(" · ");
    li.lastChild.textContent = lect || "sin lectura";
    ol.appendChild(li);
    g.dias.forEach(d => {
      n++;
      const di = document.createElement("li");
      di.className = "o-dia";
      di.innerHTML = "<b></b><span></span><small></small>";
      di.querySelector("b").textContent = n;
      di.querySelector("span").textContent = d.titulo;
      di.querySelector("small").textContent = `~${Planes.minutos(d.bloques)} min` + ((d.tareas || []).length ? ` · ${d.tareas.length} tareas` : "");
      ol.appendChild(di);
    });
  });
  $("btn-confirmar").textContent = plan.publicado ? "Confirmar y actualizar" : "Confirmar y publicar";
  $("modal-publicar").hidden = false;
});
$("btn-volver").addEventListener("click", () => { $("modal-publicar").hidden = true; });
$("btn-confirmar").addEventListener("click", async () => {
  $("modal-publicar").hidden = true;
  await guardar(true);
});
$("btn-cancelar").addEventListener("click", () => {
  if (sinGuardar && !confirm("¿Descartar los cambios?")) return;
  cerrarPlan();
});
window.addEventListener("beforeunload", e => { if (sinGuardar) { e.preventDefault(); e.returnValue = ""; } });

// ---------- Inicio ----------
if (!Nube.activa()) {
  document.querySelector(".contenedor").innerHTML = '<section class="tarjeta"><h2>Falta configurar el script de Google</h2><p class="suave">Revisa config.js.</p></section>';
} else {
  const c = claveInicial();
  if (c) conectar(c); else $("sec-clave").hidden = false;
}
