/**
 * Mi Diario — script de Google (Apps Script)
 *
 * Este código se copia en un proyecto de Apps Script de tu cuenta.
 * No contiene ninguna clave: la clave se crea al ejecutar configurar()
 * y queda guardada solo en las propiedades privadas del script.
 *
 * Qué hace por ahora:
 *  - Crea en tu Drive la carpeta "Mi Diario" y la hoja "Mi Diario – datos".
 *  - Respalda y sincroniza los destacados y comentarios de la Biblia.
 *  - Lee tus Google Docs (títulos 1, 2 y 3) para armar planes de estudio.
 *  - Guarda los planes en la carpeta "Mi Diario/Planes" y tu avance en la hoja.
 *  - Respalda las frases que destacas en los estudios.
 */

const VERSION_API = 4;
const PROPS = PropertiesService.getScriptProperties();

/* =====================================================================
 * 1) CONFIGURACIÓN — ejecuta esta función UNA vez desde el editor
 * ===================================================================== */
function configurar() {
  // Carpeta
  let carpeta = obtenerPorId_(PROPS.getProperty('CARPETA_ID'), id => DriveApp.getFolderById(id));
  if (!carpeta) {
    carpeta = DriveApp.createFolder('Mi Diario');
    PROPS.setProperty('CARPETA_ID', carpeta.getId());
  }

  // Hoja de datos
  let libro = obtenerPorId_(PROPS.getProperty('HOJA_ID'), id => SpreadsheetApp.openById(id));
  if (!libro) {
    libro = SpreadsheetApp.create('Mi Diario – datos');
    DriveApp.getFileById(libro.getId()).moveTo(carpeta);
    PROPS.setProperty('HOJA_ID', libro.getId());
  }
  prepararHojas_(libro);

  // Clave secreta (solo se crea si no existe)
  let clave = PROPS.getProperty('CLAVE');
  if (!clave) {
    clave = crearClave_();
    PROPS.setProperty('CLAVE', clave);
  }

  Logger.log('✅ Listo.');
  Logger.log('Carpeta: ' + carpeta.getUrl());
  Logger.log('Hoja de datos: ' + libro.getUrl());
  Logger.log('🔑 Tu clave para la app (no la compartas): ' + clave);
}

/** Si alguna vez crees que alguien vio tu clave, ejecuta esta función para cambiarla. */
function cambiarClave() {
  const clave = crearClave_();
  PROPS.setProperty('CLAVE', clave);
  Logger.log('🔑 Nueva clave: ' + clave + '  (tendrás que ingresarla de nuevo en cada dispositivo)');
}

/* =====================================================================
 * 2) PUNTO DE ENTRADA DE LA APP
 * ===================================================================== */
function doGet() {
  return json_({ ok: true, datos: { app: 'Mi Diario', version: VERSION_API, mensaje: 'El script está funcionando.' } });
}

function doPost(e) {
  try {
    const pedido = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const claveGuardada = PROPS.getProperty('CLAVE');
    if (!claveGuardada) return json_({ ok: false, error: 'Falta ejecutar configurar() en el script.' });
    if (!pedido.clave || pedido.clave !== claveGuardada) return json_({ ok: false, error: 'Clave incorrecta.' });

    const acciones = {
      'ping': () => ({ version: VERSION_API }),
      'marcas.sincronizar': (d) => sincronizarMarcas_(d),
      'docs.leer': (d) => leerDocumento_(d),
      'planes.listar': () => listarPlanes_(),
      'planes.obtener': (d) => obtenerPlan_(d),
      'planes.guardar': (d) => guardarPlan_(d),
      'planes.eliminar': (d) => eliminarPlan_(d),
      'progreso.sincronizar': (d) => sincronizarProgreso_(d),
      'frases.sincronizar': (d) => sincronizarFrases_(d)
    };
    const accion = acciones[pedido.accion];
    if (!accion) return json_({ ok: false, error: 'Acción desconocida: ' + pedido.accion });

    const candado = LockService.getScriptLock();
    candado.waitLock(20000);
    try {
      return json_({ ok: true, datos: accion(pedido.datos || {}) });
    } finally {
      candado.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* =====================================================================
 * 3) DESTACADOS Y COMENTARIOS DE LA BIBLIA
 *    Se guardan en la pestaña "Destacados". Cada cambio lleva la fecha
 *    en que se hizo; si el mismo versículo cambió en dos dispositivos,
 *    gana el cambio más reciente. Los borrados se marcan en la columna
 *    "Borrado" para que también se borren en los demás dispositivos.
 * ===================================================================== */
const COLUMNAS_DESTACADOS = ['Clave', 'Referencia', 'Color', 'Categoría', 'Comentario', 'Actualizado', 'Borrado'];

function sincronizarMarcas_(d) {
  const libro = abrirLibro_();
  const hoja = libro.getSheetByName('Destacados');

  // --- categorías (nombres de los colores) ---
  const ajustes = leerAjustes_(libro);
  let categorias = ajustes.categorias || null;
  if (d.categorias && (!categorias || (d.categorias.t || 0) > (categorias.t || 0))) {
    categorias = { nombres: d.categorias.nombres, t: d.categorias.t };
    guardarAjuste_(libro, 'categorias', categorias);
  }
  const nombres = (categorias && categorias.nombres) || [];

  // --- destacados ---
  const enHoja = {};
  const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_DESTACADOS.length).getValues() : [];
  filas.forEach(f => {
    const [clave, , color, , comentario, actualizado, borrado] = f;
    if (!clave) return;
    const m = { t: Number(actualizado) || 0 };
    if (borrado === true || borrado === 'TRUE') m.borrado = true;
    else {
      if (color !== '' && color !== null) m.c = Number(color) - 1;   // en la hoja los colores van del 1 al 4
      if (comentario) m.n = String(comentario);
    }
    enHoja[clave] = m;
  });

  const delCelular = d.marcas || {};
  const resultado = Object.assign({}, enHoja);
  Object.keys(delCelular).forEach(k => {
    const m = delCelular[k];
    if (!resultado[k] || (m.t || 0) > (resultado[k].t || 0)) resultado[k] = limpiarMarca_(m);
  });

  // Borrados de más de 90 días ya no hace falta recordarlos
  const limite = Date.now() - 90 * 24 * 3600 * 1000;
  Object.keys(resultado).forEach(k => { if (resultado[k].borrado && resultado[k].t < limite) delete resultado[k]; });

  // Reescribe la pestaña (ordenada por libro, capítulo y versículo)
  const claves = Object.keys(resultado).sort(ordenBiblico_);
  const nuevas = claves.map(k => {
    const m = resultado[k];
    return [
      k,
      referencia_(k),
      m.c != null ? m.c + 1 : '',
      m.c != null ? (nombres[m.c] || '') : '',
      m.n || '',
      m.t || 0,
      !!m.borrado
    ];
  });
  if (hoja.getLastRow() > 1) hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_DESTACADOS.length).clearContent();
  if (nuevas.length) hoja.getRange(2, 1, nuevas.length, COLUMNAS_DESTACADOS.length).setValues(nuevas);

  return { marcas: resultado, categorias: categorias };
}

function limpiarMarca_(m) {
  const r = { t: Number(m.t) || Date.now() };
  if (m.borrado) { r.borrado = true; return r; }
  if (m.c != null && m.c >= 0 && m.c <= 3) r.c = Number(m.c);
  if (m.n) r.n = String(m.n).slice(0, 280);
  return r;
}

/* =====================================================================
 * 4) LEER UN GOOGLE DOC (para el editor de planes)
 *    Devuelve cada párrafo con su nivel: 1, 2 o 3 para Título 1, 2 y 3,
 *    y 0 para texto normal.
 * ===================================================================== */
function leerDocumento_(d) {
  const id = idDeEnlace_(d.enlace || d.id || '');
  if (!id) throw new Error('No reconozco ese enlace de Google Docs.');
  let doc;
  try { doc = DocumentApp.openById(id); }
  catch (e) { throw new Error('No pude abrir ese documento. Revisa que sea un Google Doc de tu cuenta.'); }
  const H = DocumentApp.ParagraphHeading;
  const niveles = {};
  niveles[H.HEADING1] = 1; niveles[H.HEADING2] = 2; niveles[H.HEADING3] = 3;
  const parrafos = [];
  doc.getBody().getParagraphs().forEach(p => {
    const texto = p.getText().replace(/\s+$/, '');
    if (!texto.trim()) return;
    parrafos.push([niveles[p.getHeading()] || 0, texto]);
  });
  return { id: id, titulo: doc.getName(), parrafos: parrafos };
}

function idDeEnlace_(enlace) {
  const m = String(enlace).match(/\/d\/([a-zA-Z0-9_-]{20,})/) || String(enlace).match(/^([a-zA-Z0-9_-]{20,})$/);
  return m ? m[1] : null;
}

/* =====================================================================
 * 5) PLANES DE ESTUDIO
 *    Cada plan es un archivo .json en "Mi Diario/Planes" (privado en tu
 *    Drive). La pestaña "Planes" de la hoja es el índice.
 * ===================================================================== */
const COLUMNAS_PLANES = ['Id', 'Nombre', 'Mensajes', 'Días', 'Archivo', 'Actualizado', 'Publicado'];

function carpetaPlanes_() {
  let c = obtenerPorId_(PROPS.getProperty('PLANES_ID'), id => DriveApp.getFolderById(id));
  if (!c) {
    const raiz = DriveApp.getFolderById(PROPS.getProperty('CARPETA_ID'));
    c = raiz.createFolder('Planes');
    PROPS.setProperty('PLANES_ID', c.getId());
  }
  return c;
}

function filasPlanes_(hoja) {
  return hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_PLANES.length).getValues() : [];
}

function listarPlanes_() {
  const hoja = abrirLibro_().getSheetByName('Planes');
  return filasPlanes_(hoja).filter(f => f[0]).map(f => ({
    id: String(f[0]), nombre: f[1], mensajes: Number(f[2]) || 0, dias: Number(f[3]) || 0,
    actualizado: f[5] instanceof Date ? f[5].getTime() : Number(f[5]) || 0,
    publicado: f[6] === '' ? true : (f[6] === true || f[6] === 'TRUE')   // los planes antiguos quedan publicados
  }));
}

function obtenerPlan_(d) {
  const hoja = abrirLibro_().getSheetByName('Planes');
  const fila = filasPlanes_(hoja).find(f => String(f[0]) === String(d.id));
  if (!fila) throw new Error('No encontré ese plan.');
  return JSON.parse(DriveApp.getFileById(fila[4]).getBlob().getDataAsString('UTF-8'));
}

function guardarPlan_(d) {
  const plan = d.plan;
  if (!plan || !plan.id || !plan.nombre) throw new Error('El plan no tiene nombre.');
  plan.actualizado = Date.now();
  const contenido = JSON.stringify(plan);
  const hoja = abrirLibro_().getSheetByName('Planes');
  const filas = filasPlanes_(hoja);
  const i = filas.findIndex(f => String(f[0]) === plan.id);
  let archivoId = i >= 0 ? filas[i][4] : null;
  const archivo = obtenerPorId_(archivoId, id => DriveApp.getFileById(id));
  if (archivo) {
    archivo.setContent(contenido);
    archivo.setName(plan.nombre + '.json');
  } else {
    archivoId = carpetaPlanes_().createFile(plan.nombre + '.json', contenido, 'application/json').getId();
  }
  const dias = (plan.grupos || []).reduce((n, g) => n + (g.dias || []).length, 0);
  const valores = [[plan.id, plan.nombre, (plan.grupos || []).length, dias, archivoId, new Date(plan.actualizado), plan.publicado !== false]];
  hoja.getRange(i >= 0 ? i + 2 : hoja.getLastRow() + 1, 1, 1, COLUMNAS_PLANES.length).setValues(valores);
  return { id: plan.id, actualizado: plan.actualizado };
}

function eliminarPlan_(d) {
  const hoja = abrirLibro_().getSheetByName('Planes');
  const filas = filasPlanes_(hoja);
  const i = filas.findIndex(f => String(f[0]) === String(d.id));
  if (i < 0) return { eliminado: false };
  const archivo = obtenerPorId_(filas[i][4], id => DriveApp.getFileById(id));
  if (archivo) archivo.setTrashed(true);   // queda en la papelera de Drive por si te arrepientes
  hoja.deleteRow(i + 2);
  return { eliminado: true };
}

/* =====================================================================
 * 6) AVANCE DE LOS PLANES
 *    Pestaña "Progreso": una fila por cada cosa marcada (lectura, estudio
 *    o tarea de un día). Gana el cambio más reciente, igual que los
 *    destacados.
 * ===================================================================== */
const COLUMNAS_PROGRESO = ['Plan', 'Clave', 'Hecho', 'Actualizado'];

function sincronizarProgreso_(d) {
  const plan = String(d.plan || '');
  if (!plan) throw new Error('Falta el plan.');
  const hoja = abrirLibro_().getSheetByName('Progreso');
  const todas = hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_PROGRESO.length).getValues() : [];
  const otras = [], actual = {};
  todas.forEach(f => {
    if (!f[0]) return;
    if (String(f[0]) === plan) actual[f[1]] = { h: f[2] === true || f[2] === 'TRUE', t: Number(f[3]) || 0 };
    else otras.push(f);
  });
  const delCelular = d.progreso || {};
  Object.keys(delCelular).forEach(k => {
    const p = delCelular[k];
    if (!actual[k] || (p.t || 0) > actual[k].t) actual[k] = { h: !!p.h, t: Number(p.t) || 0 };
  });
  const nuevas = otras.concat(Object.keys(actual).sort().map(k => [plan, k, actual[k].h, actual[k].t]));
  if (hoja.getLastRow() > 1) hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_PROGRESO.length).clearContent();
  if (nuevas.length) hoja.getRange(2, 1, nuevas.length, COLUMNAS_PROGRESO.length).setValues(nuevas);
  return { progreso: actual };
}

/* =====================================================================
 * 7) FRASES DESTACADAS DE LOS ESTUDIOS
 *    Pestaña "Frases": una fila por frase destacada, con el estudio y el
 *    día al que pertenece. Gana el cambio más reciente.
 * ===================================================================== */
const COLUMNAS_FRASES = ['Clave', 'Plan', 'Estudio', 'Día', 'Título del día', 'Frase', 'Actualizado', 'Borrado'];

function sincronizarFrases_(d) {
  const hoja = abrirLibro_().getSheetByName('Frases');
  const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_FRASES.length).getValues() : [];
  const actual = {};
  filas.forEach(f => {
    const [k, p, pn, dn, dt, x, t, borrado] = f;
    if (!k) return;
    const partes = String(k).split('|');
    actual[k] = (borrado === true || borrado === 'TRUE')
      ? { borrado: true, t: Number(t) || 0 }
      : { p: String(p), pn: String(pn), d: partes[1], dn: Number(dn) || 0, dt: String(dt), x: String(x), t: Number(t) || 0 };
  });
  const delCelular = d.frases || {};
  Object.keys(delCelular).forEach(k => {
    const f = delCelular[k];
    if (actual[k] && (f.t || 0) <= actual[k].t) return;
    actual[k] = f.borrado ? { borrado: true, t: Number(f.t) || Date.now() }
      : { p: String(f.p || ''), pn: String(f.pn || ''), d: String(f.d || ''), dn: Number(f.dn) || 0, dt: String(f.dt || ''), x: String(f.x || '').slice(0, 1500), t: Number(f.t) || Date.now() };
  });
  const limite = Date.now() - 90 * 24 * 3600 * 1000;
  Object.keys(actual).forEach(k => { if (actual[k].borrado && actual[k].t < limite) delete actual[k]; });

  const claves = Object.keys(actual).sort((a, b) => {
    const A = actual[a], B = actual[b];
    return String(A.pn || '').localeCompare(String(B.pn || '')) || (A.dn || 0) - (B.dn || 0) || a.localeCompare(b, undefined, { numeric: true });
  });
  const nuevas = claves.map(k => {
    const f = actual[k];
    return [k, f.p || '', f.pn || '', f.dn || '', f.dt || '', f.x || '', f.t || 0, !!f.borrado];
  });
  if (hoja.getLastRow() > 1) hoja.getRange(2, 1, hoja.getLastRow() - 1, COLUMNAS_FRASES.length).clearContent();
  if (nuevas.length) hoja.getRange(2, 1, nuevas.length, COLUMNAS_FRASES.length).setValues(nuevas);
  return { frases: actual };
}

/* =====================================================================
 * 8) UTILIDADES
 * ===================================================================== */
const LIBROS_ = ['GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA','1KI','2KI','1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNG','ISA','JER','LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAM','HAB','ZEP','HAG','ZEC','MAL','MAT','MRK','LUK','JHN','ACT','ROM','1CO','2CO','GAL','EPH','PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB','JAS','1PE','2PE','1JN','2JN','3JN','JUD','REV'];
const NOMBRES_ = ['Génesis','Éxodo','Levítico','Números','Deuteronomio','Josué','Jueces','Rut','1 Samuel','2 Samuel','1 Reyes','2 Reyes','1 Crónicas','2 Crónicas','Esdras','Nehemías','Ester','Job','Salmos','Proverbios','Eclesiastés','Cantares','Isaías','Jeremías','Lamentaciones','Ezequiel','Daniel','Oseas','Joel','Amós','Abdías','Jonás','Miqueas','Nahúm','Habacuc','Sofonías','Hageo','Zacarías','Malaquías','Mateo','Marcos','Lucas','Juan','Hechos','Romanos','1 Corintios','2 Corintios','Gálatas','Efesios','Filipenses','Colosenses','1 Tesalonicenses','2 Tesalonicenses','1 Timoteo','2 Timoteo','Tito','Filemón','Hebreos','Santiago','1 Pedro','2 Pedro','1 Juan','2 Juan','3 Juan','Judas','Apocalipsis'];

function referencia_(k) {
  const [b, c, v] = k.split('.');
  const i = LIBROS_.indexOf(b);
  return (i >= 0 ? NOMBRES_[i] : b) + ' ' + c + ':' + v;
}
function ordenBiblico_(a, b) {
  const p = k => { const [l, c, v] = k.split('.'); return LIBROS_.indexOf(l) * 1e6 + Number(c) * 1e3 + Number(v); };
  return p(a) - p(b);
}

function abrirLibro_() {
  const id = PROPS.getProperty('HOJA_ID');
  if (!id) throw new Error('Falta ejecutar configurar() en el script.');
  const libro = SpreadsheetApp.openById(id);
  prepararHojas_(libro);
  return libro;
}

function prepararHojas_(libro) {
  asegurarHoja_(libro, 'Destacados', COLUMNAS_DESTACADOS, [70, 150, 60, 110, 380, 120, 70]);
  asegurarHoja_(libro, 'Ajustes', ['Clave', 'Valor', 'Actualizado'], [120, 400, 140]);
  const hp = asegurarHoja_(libro, 'Planes', COLUMNAS_PLANES, [140, 260, 80, 60, 260, 140, 80]);
  if (hp.getRange(1, 7).getValue() !== 'Publicado') hp.getRange(1, 1, 1, COLUMNAS_PLANES.length).setValues([COLUMNAS_PLANES]).setFontWeight('bold').setBackground('#ffd3dd');
  asegurarHoja_(libro, 'Progreso', COLUMNAS_PROGRESO, [140, 200, 70, 140]);
  asegurarHoja_(libro, 'Frases', COLUMNAS_FRASES, [200, 120, 180, 50, 200, 420, 120, 70]);
  // borra la pestaña vacía que Google crea por defecto
  ['Hoja 1', 'Sheet1'].forEach(n => {
    const h = libro.getSheetByName(n);
    if (h && libro.getSheets().length > 1 && h.getLastRow() === 0) libro.deleteSheet(h);
  });
}

function asegurarHoja_(libro, nombre, columnas, anchos) {
  let h = libro.getSheetByName(nombre);
  if (h) return h;
  h = libro.insertSheet(nombre);
  h.getRange(1, 1, 1, columnas.length).setValues([columnas]).setFontWeight('bold').setBackground('#ffd3dd');
  h.setFrozenRows(1);
  anchos.forEach((w, i) => h.setColumnWidth(i + 1, w));
  return h;
}

function leerAjustes_(libro) {
  const h = libro.getSheetByName('Ajustes');
  const r = {};
  if (h.getLastRow() > 1) {
    h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().forEach(([k, v]) => {
      if (k) { try { r[k] = JSON.parse(v); } catch (e) { r[k] = v; } }
    });
  }
  return r;
}

function guardarAjuste_(libro, clave, valor) {
  const h = libro.getSheetByName('Ajustes');
  const n = h.getLastRow();
  const claves = n > 1 ? h.getRange(2, 1, n - 1, 1).getValues().map(f => f[0]) : [];
  const i = claves.indexOf(clave);
  const fila = i >= 0 ? i + 2 : n + 1;
  h.getRange(fila, 1, 1, 3).setValues([[clave, JSON.stringify(valor), new Date()]]);
}

function obtenerPorId_(id, abrir) {
  if (!id) return null;
  try { return abrir(id); } catch (e) { return null; }
}

function crearClave_() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now());
  let s = '';
  for (let i = 0; i < 16; i++) s += letras[(bytes[i] + 256) % letras.length];
  return s.match(/.{4}/g).join('-');   // ej.: k7mp-3qxa-...
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
