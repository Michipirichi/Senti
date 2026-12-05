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
 *  - Respalda las frases que destacas en los estudios, las destaca también
 *    en tu Doc y pone tus comentarios en el panel de comentarios del Doc.
 *  - Guarda tus apuntes como Google Docs en "Mi Diario/Apuntes", ordenados
 *    en carpetas, y trae a la app lo que edites directamente en Docs.
 *  - Lee y escribe en Google Calendar (eventos, pruebas con nota, cumpleaños).
 *  - Lista tus libros (PDF y EPUB) de "Mi Diario/Libros" y se los pasa a la app.
 */

const VERSION_API = 22;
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
      'frases.sincronizar': (d) => sincronizarFrases_(d),
      'apuntes.sincronizar': (d) => sincronizarApuntes_(d),
      'apuntes.importar': (d) => importarApunte_(d),
      'calendario.calendarios': () => listarCalendarios_(),
      'cumpleanos.hoy': (d) => cumpleanosHoy_(d),
      'calendario.eventos': (d) => eventosCalendario_(d),
      'calendario.guardar': (d) => guardarEvento_(d),
      'calendario.borrar': (d) => borrarEvento_(d),
      'horario.sincronizar': (d) => sincronizarHorario_(d),
      'libros.sincronizar': (d) => sincronizarLibros_(d),
      'libros.descargar': (d) => descargarLibro_(d),
      'libros.portada': (d) => guardarPortada_(d),
      'libros.leerPortada': (d) => leerPortada_(d),
      'libros.mover': (d) => moverLibro_(d),
      'subrayados.sincronizar': (d) => sincronizarSubrayados_(d),
      'universidad.sincronizar': (d) => sincronizarUniversidad_(d),
      'finanzas.sincronizar': (d) => sincronizarFinanzas_(d),
      'apuntes.agregarCita': (d) => agregarCitaApunte_(d)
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
const COLUMNAS_FRASES = ['Clave', 'Plan', 'Estudio', 'Día', 'Título del día', 'Frase', 'Actualizado', 'Borrado',
  'Comentario', 'Doc', 'Destacada en el Doc', 'Id comentario', 'Comentario en el Doc', 'Estado en el Doc'];
const COLOR_DOC = '#ead5e8';   // Lilac Fizz suave, para que el texto se siga leyendo en Docs

function sincronizarFrases_(d) {
  const hoja = abrirLibro_().getSheetByName('Frases');
  const n = COLUMNAS_FRASES.length;
  const filas = hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, n).getValues() : [];
  const actual = {};
  filas.forEach(f => {
    const [k, p, pn, dn, dt, x, t, borrado, com, doc, enDoc, comId, comDoc, estado] = f;
    if (!k) return;
    actual[k] = {
      p: String(p), pn: String(pn), d: String(k).split('|')[1], dn: Number(dn) || 0, dt: String(dt), x: String(x),
      t: Number(t) || 0, borrado: borrado === true || borrado === 'TRUE', n: String(com || ''),
      doc: String(doc || ''), enDoc: enDoc === true || enDoc === 'TRUE', comId: String(comId || ''), comDoc: String(comDoc || ''),
      estado: String(estado || '')
    };
  });

  // Mezcla: gana el cambio más reciente, pero se conserva lo que el script ya hizo en el Doc
  const delCelular = d.frases || {};
  Object.keys(delCelular).forEach(k => {
    const f = delCelular[k];
    const prev = actual[k];
    if (prev && (f.t || 0) <= prev.t) return;
    const base = prev || {};
    actual[k] = {
      p: String(f.p || base.p || ''), pn: String(f.pn || base.pn || ''), d: String(f.d || base.d || ''),
      dn: Number(f.dn || base.dn) || 0, dt: String(f.dt || base.dt || ''), x: String(f.x || base.x || '').slice(0, 1500),
      doc: String(f.doc || base.doc || ''), t: Number(f.t) || Date.now(), borrado: !!f.borrado,
      n: f.borrado ? '' : String(f.n || '').slice(0, 280),
      enDoc: !!base.enDoc, comId: base.comId || '', comDoc: base.comDoc || '', estado: ''
    };
  });

  aplicarFrasesEnDocs_(actual);

  // Borrados viejos ya aplicados en el Doc: se pueden olvidar
  const limite = Date.now() - 90 * 24 * 3600 * 1000;
  Object.keys(actual).forEach(k => {
    const f = actual[k];
    if (f.borrado && f.t < limite && !f.enDoc && !f.comId) delete actual[k];
  });

  const claves = Object.keys(actual).sort((a, b) => {
    const A = actual[a], B = actual[b];
    return String(A.pn).localeCompare(String(B.pn)) || (A.dn - B.dn) || a.localeCompare(b, undefined, { numeric: true });
  });
  const nuevas = claves.map(k => {
    const f = actual[k];
    return [k, f.p, f.pn, f.dn || '', f.dt, f.borrado ? '' : f.x, f.t, f.borrado, f.n, f.doc, f.enDoc, f.comId, f.comDoc, f.estado];
  });
  if (hoja.getRange(1, n).getValue() !== COLUMNAS_FRASES[n - 1]) {
    hoja.getRange(1, 1, 1, n).setValues([COLUMNAS_FRASES]).setFontWeight('bold').setBackground('#ffd3dd');
  }
  if (hoja.getLastRow() > 1) hoja.getRange(2, 1, hoja.getLastRow() - 1, n).clearContent();
  if (nuevas.length) hoja.getRange(2, 1, nuevas.length, n).setValues(nuevas);

  // Al celular solo le devuelvo lo que usa
  const respuesta = {};
  Object.keys(actual).forEach(k => {
    const f = actual[k];
    respuesta[k] = f.borrado ? { borrado: true, t: f.t }
      : { p: f.p, pn: f.pn, d: f.d, dn: f.dn, dt: f.dt, x: f.x, n: f.n || undefined, doc: f.doc || undefined, t: f.t };
  });
  return { frases: respuesta };
}

/** Destaca o quita el destacado de cada frase en su Doc, y crea/edita/borra su comentario en el panel. */
function aplicarFrasesEnDocs_(registros) {
  const porDoc = {};
  Object.keys(registros).forEach(k => {
    const f = registros[k];
    if (!f.doc) return;
    const quiereMarca = !f.borrado;
    const quiereCom = f.borrado ? '' : (f.n || '');
    if (quiereMarca !== f.enDoc || quiereCom !== f.comDoc) (porDoc[f.doc] = porDoc[f.doc] || []).push(k);
  });
  Object.keys(porDoc).forEach(docId => {
    let cuerpo = null;
    try { cuerpo = DocumentApp.openById(docId).getBody(); }
    catch (e) { porDoc[docId].forEach(k => { registros[k].estado = 'No pude abrir el Doc'; }); return; }
    porDoc[docId].forEach(k => {
      const f = registros[k];
      try {
        const quiereMarca = !f.borrado;
        if (quiereMarca !== f.enDoc) {
          const ok = f.x ? marcarEnDoc_(cuerpo, f.x, quiereMarca) : false;
          if (ok || !quiereMarca) f.enDoc = quiereMarca;
          if (!ok && quiereMarca) f.estado = 'No encontré la frase en el Doc';
        }
        const quiereCom = f.borrado ? '' : (f.n || '');
        if (quiereCom !== f.comDoc) {
          if (!quiereCom) {
            if (f.comId) comentarioDrive_('DELETE', docId, f.comId);
            f.comId = '';
          } else if (f.comId) {
            comentarioDrive_('PATCH', docId, f.comId, { content: textoComentario_(f) });
          } else {
            f.comId = comentarioDrive_('POST', docId, null, {
              content: textoComentario_(f),
              quotedFileContent: { mimeType: 'text/plain', value: f.x.slice(0, 500) }
            }).id || '';
          }
          f.comDoc = quiereCom;
        }
      } catch (e) {
        f.estado = String(e && e.message || e).slice(0, 200);
      }
    });
  });
}

function marcarEnDoc_(cuerpo, frase, marcar) {
  // findText usa expresiones regulares: se escapan los signos y los espacios aceptan cualquier espacio
  const patron = t => t.trim().split(/\s+/).map(p => p.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&')).join('\\s+');
  let r = cuerpo.findText(patron(frase));
  if (!r && frase.length > 160) r = cuerpo.findText(patron(frase.slice(0, 150).replace(/\s+\S*$/, '')));
  if (!r) return false;
  r.getElement().asText().setBackgroundColor(r.getStartOffset(), r.getEndOffsetInclusive(), marcar ? COLOR_DOC : null);
  return true;
}

function textoComentario_(f) {
  const cita = f.x.length > 160 ? f.x.slice(0, 157).replace(/\s+\S*$/, '') + '…' : f.x;
  return '«' + cita + '»\n\n' + f.n + '\n\n— Día ' + f.dn + ' · ' + f.dt + ' (Mi Diario)';
}

function comentarioDrive_(metodo, docId, comId, cuerpo) {
  const url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(docId) + '/comments' +
    (comId ? '/' + encodeURIComponent(comId) : '') + '?fields=id';
  const opciones = {
    method: metodo.toLowerCase(),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  };
  if (cuerpo) { opciones.contentType = 'application/json'; opciones.payload = JSON.stringify(cuerpo); }
  const r = UrlFetchApp.fetch(url, opciones);
  const c = r.getResponseCode();
  if (metodo === 'DELETE' && (c === 404 || c < 300)) return {};
  if (c >= 300) throw new Error('Drive respondió ' + c + ': ' + r.getContentText().slice(0, 140));
  const txt = r.getContentText();
  return txt ? JSON.parse(txt) : {};
}

/* =====================================================================
 * 8) APUNTES
 *    Carpetas y series en la pestaña "Carpetas" (con su carpeta de Drive).
 *    Cada carpeta elige cómo se guardan sus apuntes en Docs:
 *      - "pestanas": un solo Doc con el nombre de la carpeta y una pestaña por apunte
 *      - "docs":     un Doc por apunte, con el título del apunte arriba (estilo Título)
 *    Los apuntes sin carpeta van como Docs separados.
 *    Formatos que se conservan: títulos, listas, negrita, cursiva, 6 colores de letra y 3 tamaños.
 *    Las marcas de minuto del video quedan como enlaces a YouTube en ese segundo,
 *    y las marcas de página de un libro, como enlaces a su archivo en Drive.
 *  (Calendario: ver sección 10. Ramos, horario y semestre: pestañas Ramos y Horario.)
 *    Las citas quedan como «Referencia (Versión): “texto”»: la referencia rosada, en cursiva y enlazada a BibleGateway.
 *    Las pestañas usan el servicio avanzado "Google Docs API" (hay que activarlo una vez).
 * ===================================================================== */
const COLUMNAS_CARPETAS = ['Id', 'Nombre', 'Color', 'Tipo', 'Dentro de', 'Orden', 'Carpeta Drive', 'Actualizado', 'Borrado',
  'Modo', 'Doc de la carpeta', 'En el menú'];
const COLUMNAS_APUNTES = ['Id', 'Título', 'Carpeta', 'Orden', 'Video', 'Doc', 'Actualizado', 'Escrito en el Doc', 'Borrado',
  'Pestaña', 'Huella'];
const FUCSIA = '#d8487a';
// Colores de letra de la app (los mismos tonos que en modo claro) y tamaños: s = pequeña, g = grande
const COLORES_TEXTO_ = { f: FUCSIA, r: '#d9727f', l: '#a66aa2', d: '#5f73a8', p: '#5b8fb8', m: '#4e9a7b' };
const COLOR_REF_CITA = '#d9727f', COLOR_VERSION_CITA = '#8a8296';
// Los 5 colores de los destacados (Biblia y libros), en tonos que se leen como letra
const COLORES_SUBRAYADO_ = ['#d9727f', '#5b8fb8', '#5f73a8', '#a66aa2', '#4e9a7b'];
function enlaceLibro_(bl) {
  // el color y la ubicación van al final del enlace, para leerlos de vuelta (y para saltar al lugar)
  return 'https://drive.google.com/file/d/' + encodeURIComponent(bl.id || '') + '/view#midiario=' +
    encodeURIComponent('c:' + (Number(bl.c) || 0) + '&p:' + String(bl.p || ''));
}
const TAMANOS_ = { s: 9, n: 11, g: 14 };
function rgbHex_(h) { h = String(h || '').replace('#', ''); if (h.length === 3) h = h.replace(/(.)/g, '$1$1'); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); }
// Pasa un color de Docs a la letra de la paleta: el tono exacto, o el más parecido.
// Al importar (cualquierColor) todo color con tinte cuenta; si no, solo los que se parecen bastante.
function letraColor_(col, cualquierColor) {
  col = String(col || '').toLowerCase();
  if (!col) return '';
  for (const k in COLORES_TEXTO_) if (COLORES_TEXTO_[k] === col) return k;
  const v = rgbHex_(col);
  if (v.some(isNaN) || Math.max.apply(null, v) - Math.min.apply(null, v) < 28) return '';   // negro, gris o blanco
  let mejor = '', dist = Infinity;
  Object.keys(COLORES_TEXTO_).forEach(k => {
    const p = rgbHex_(COLORES_TEXTO_[k]);
    const d = Math.pow(v[0] - p[0], 2) * 2 + Math.pow(v[1] - p[1], 2) * 4 + Math.pow(v[2] - p[2], 2) * 3;
    if (d < dist) { dist = d; mejor = k; }
  });
  return (cualquierColor || dist <= 9000) ? mejor : '';
}

function carpetaApuntesRaiz_() {
  let c = obtenerPorId_(PROPS.getProperty('APUNTES_ID'), id => DriveApp.getFolderById(id));
  if (!c) {
    c = DriveApp.getFolderById(PROPS.getProperty('CARPETA_ID')).createFolder('Apuntes');
    PROPS.setProperty('APUNTES_ID', c.getId());
  }
  return c;
}

function leerTabla_(hoja, n) {
  return hoja.getLastRow() > 1 ? hoja.getRange(2, 1, hoja.getLastRow() - 1, n).getValues() : [];
}
function escribirTabla_(hoja, n, filas) {
  if (hoja.getLastRow() > 1) hoja.getRange(2, 1, hoja.getLastRow() - 1, n).clearContent();
  if (filas.length) hoja.getRange(2, 1, filas.length, n).setValues(filas);
}
function actualizarEncabezado_(hoja, columnas) {
  if (hoja.getRange(1, columnas.length).getValue() !== columnas[columnas.length - 1]) {
    hoja.getRange(1, 1, 1, columnas.length).setValues([columnas]).setFontWeight('bold').setBackground('#ffd3dd');
  }
}
const esVerdad_ = v => v === true || v === 'TRUE';
const huella_ = b => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(b || [])));

// ---------- pestañas (servicio avanzado de Docs) ----------
function servicioDocs_() {
  if (typeof Docs === 'undefined') throw new Error('Falta activar el servicio "Google Docs API" en el script (Servicios → +).');
  return Docs;
}
function crearPestana_(docId, titulo) {
  const r = servicioDocs_().Documents.batchUpdate({ requests: [{ addDocumentTab: { tabProperties: { title: titulo || 'Apunte' } } }] }, docId);
  return r.replies[0].addDocumentTab.tabProperties.tabId;
}
function renombrarPestana_(docId, tabId, titulo) {
  servicioDocs_().Documents.batchUpdate({ requests: [{ updateDocumentTabProperties: { tabProperties: { tabId: tabId, title: titulo || 'Apunte' }, fields: 'title' } }] }, docId);
}
function quitarPestana_(docId, tabId) {
  const doc = obtenerPorId_(docId, x => DocumentApp.openById(x));
  if (!doc) return;
  const tabs = doc.getTabs();
  if (!tabs.some(t => t.getId() === tabId)) return;
  if (tabs.length > 1) {
    servicioDocs_().Documents.batchUpdate({ requests: [{ deleteTab: { tabId: tabId } }] }, docId);
  } else {
    // un Doc no puede quedar sin pestañas: se vacía y queda libre para el próximo apunte
    doc.getTab(tabId).asDocumentTab().getBody().clear();
    doc.saveAndClose();
    renombrarPestana_(docId, tabId, 'Sin apuntes');
  }
}

function cuerpoDe_(doc, tabId) {
  if (!tabId) return doc.getBody();
  const tab = doc.getTab(tabId);
  if (!tab) throw new Error('No encuentro la pestaña del apunte en el Doc');
  return tab.asDocumentTab().getBody();
}
// Abre un Doc y la pestaña indicada. Una pestaña recién creada con la API a veces tarda en
// aparecer para DocumentApp: se cierra, se espera un poco y se vuelve a abrir.
function abrirPestana_(docId, tabId) {
  for (let i = 0; i < 5; i++) {
    const doc = DocumentApp.openById(docId);
    const tab = doc.getTab(tabId);
    if (tab) return { doc: doc, cuerpo: tab.asDocumentTab().getBody() };
    try { doc.saveAndClose(); } catch (e) {}
    Utilities.sleep(700 * (i + 1));
  }
  throw new Error('Google Docs no terminó de crear la pestaña; se reintenta en la próxima sincronización');
}
// ¿El apunte quedó vacío? (sin texto ni citas)
const bloquesVacios_ = b => !(b || []).some(x => x.t === 'c' || x.t === 'q' || (x.r || []).some(r => String(r[0] || '').trim()));

function sincronizarApuntes_(d) {
  const libro = abrirLibro_();
  const hC = libro.getSheetByName('Carpetas'), hA = libro.getSheetByName('Apuntes');
  actualizarEncabezado_(hC, COLUMNAS_CARPETAS);
  actualizarEncabezado_(hA, COLUMNAS_APUNTES);
  const raiz = carpetaApuntesRaiz_();

  // ---------- carpetas ----------
  const carpetas = {};
  leerTabla_(hC, COLUMNAS_CARPETAS.length).forEach(f => {
    if (!f[0]) return;
    carpetas[f[0]] = { n: String(f[1]), c: Number(f[2]) || 0, tipo: String(f[3] || 'carpeta'), padre: String(f[4] || ''),
      o: Number(f[5]) || 0, drive: String(f[6] || ''), t: Number(f[7]) || 0, borrado: esVerdad_(f[8]),
      modo: f[9] === 'pestanas' ? 'pestanas' : 'docs', doc: String(f[10] || ''), menu: esVerdad_(f[11]) };
  });
  const cambiosCarpetas = [];
  Object.keys(d.carpetas || {}).forEach(id => {
    const c = d.carpetas[id], prev = carpetas[id];
    if (prev && (c.t || 0) <= prev.t) return;
    carpetas[id] = { n: String(c.n || 'Carpeta').slice(0, 80), c: Number(c.c) || 0, tipo: c.tipo === 'serie' ? 'serie' : 'carpeta',
      padre: String(c.padre || ''), o: Number(c.o) || 0, drive: prev ? prev.drive : '', t: Number(c.t) || Date.now(), borrado: !!c.borrado,
      modo: c.modo === 'pestanas' ? 'pestanas' : 'docs', doc: prev ? prev.doc : '', menu: !!c.menu };
    cambiosCarpetas.push(id);
  });
  const vivaC = id => id && carpetas[id] && !carpetas[id].borrado;
  const carpetaDrive = (id) => {
    if (!vivaC(id)) return raiz;
    const c = carpetas[id];
    let f = obtenerPorId_(c.drive, x => DriveApp.getFolderById(x));
    if (!f) { f = carpetaDrive(c.padre).createFolder(c.n); c.drive = f.getId(); }
    return f;
  };
  cambiosCarpetas.forEach(id => {
    const c = carpetas[id];
    try {
      if (c.borrado) {
        const f = obtenerPorId_(c.drive, x => DriveApp.getFolderById(x)); if (f) f.setTrashed(true);
        const doc = obtenerPorId_(c.doc, x => DriveApp.getFileById(x)); if (doc) doc.setTrashed(true);
        return;
      }
      const f = carpetaDrive(id);
      if (f.getName() !== c.n) f.setName(c.n);
      const padre = carpetaDrive(c.padre);
      const padres = f.getParents();
      if (padres.hasNext() && padres.next().getId() !== padre.getId()) f.moveTo(padre);
      const doc = obtenerPorId_(c.doc, x => DriveApp.getFileById(x));
      if (doc && doc.getName() !== c.n) doc.setName(c.n);
    } catch (e) { /* se reintenta en la próxima sincronización */ }
  });
  // Doc de una carpeta en modo pestañas (se crea al poner el primer apunte)
  const docDeCarpeta = (ca) => {
    const c = carpetas[ca];
    let doc = obtenerPorId_(c.doc, x => DocumentApp.openById(x));
    if (!doc) {
      doc = DocumentApp.create(c.n);
      c.doc = doc.getId();
      DriveApp.getFileById(c.doc).moveTo(carpetaDrive(ca));
    }
    return doc;
  };
  const modoDe = (ca) => vivaC(ca) && carpetas[ca].modo === 'pestanas' ? 'pestanas' : 'docs';

  // ---------- apuntes ----------
  const apuntes = {};
  leerTabla_(hA, COLUMNAS_APUNTES.length).forEach(f => {
    if (!f[0]) return;
    apuntes[f[0]] = { ti: String(f[1]), ca: String(f[2] || ''), o: Number(f[3]) || 0, v: String(f[4] || ''), doc: String(f[5] || ''),
      t: Number(f[6]) || 0, escrito: Number(f[7]) || 0, borrado: esVerdad_(f[8]), tab: String(f[9] || ''), huella: String(f[10] || '') };
  });
  const antes = {};          // cómo estaba cada apunte antes de este cambio
  const entrante = {};       // id -> bloques que mandó el celular
  const contenidos = {};     // id -> bloques que hay que mandar al celular
  Object.keys(d.apuntes || {}).forEach(id => {
    const a = d.apuntes[id], prev = apuntes[id];
    if (prev && (a.t || 0) <= prev.t) return;
    antes[id] = prev ? Object.assign({}, prev) : null;
    apuntes[id] = { ti: String(a.ti || 'Sin título').slice(0, 120), ca: String(a.ca || ''), o: Number(a.o) || 0, v: String(a.v || ''),
      doc: prev ? prev.doc : '', tab: prev ? prev.tab : '', huella: prev ? prev.huella : '',
      t: Number(a.t) || Date.now(), escrito: prev ? prev.escrito : 0, borrado: !!a.borrado };
    if (a.b) entrante[id] = normalizarBloques_(a.b);
  });

  const leerActual = (a) => {
    const doc = DocumentApp.openById(a.doc);
    return leerBloques_(cuerpoDe_(doc, a.tab));
  };
  const pestanaLibre = (doc) => {
    const tabs = doc.getTabs();
    if (tabs.length !== 1) return null;
    const id = tabs[0].getId(), docId = doc.getId();
    const usada = Object.keys(apuntes).some(k => !apuntes[k].borrado && apuntes[k].doc === docId && apuntes[k].tab === id);
    return usada ? null : id;
  };

  // Pone cada apunte donde corresponde según su carpeta, y escribe lo que cambió
  Object.keys(apuntes).forEach(id => {
    const a = apuntes[id];
    if (a.borrado) return;
    const prev = antes[id];
    const modo = modoDe(a.ca);
    const enLugar = modo === 'pestanas'
      ? (a.tab && a.doc && a.doc === carpetas[a.ca].doc)
      : (a.doc && !a.tab);
    if (enLugar && !entrante[id] && !prev) return;   // nada que hacer
    try {
      let bloques = entrante[id] || null;
      if (!enLugar) {
        // reubicar (apunte nuevo, cambio de carpeta o cambio de modo)
        if (!bloques && a.doc) { try { bloques = leerActual(a).b; } catch (e) { bloques = []; } }
        bloques = bloques || [];
        const viejo = { doc: a.doc, tab: a.tab };
        if (modo === 'pestanas') {
          const doc = docDeCarpeta(a.ca);
          const libre = pestanaLibre(doc);
          const docId = doc.getId();
          doc.saveAndClose();   // si queda abierto, DocumentApp no ve la pestaña que crea la API
          const tab = libre || crearPestana_(docId, a.ti);
          if (libre) renombrarPestana_(docId, tab, a.ti);
          let abierto;
          try { abierto = abrirPestana_(docId, tab); }
          catch (e) {
            // no dejar una pestaña vacía: el apunte sigue donde estaba y se reintenta
            if (!libre) { try { servicioDocs_().Documents.batchUpdate({ requests: [{ deleteTab: { tabId: tab } }] }, docId); } catch (e2) {} }
            throw e;
          }
          escribirBloques_(abierto.cuerpo, bloques, null, a.v);
          abierto.doc.saveAndClose();
          a.doc = docId; a.tab = tab;   // recién ahora, cuando el contenido ya quedó escrito
        } else {
          const doc = DocumentApp.create(a.ti);
          a.doc = doc.getId(); a.tab = '';
          escribirBloques_(doc.getBody(), bloques, a.ti, a.v);
          doc.saveAndClose();
          DriveApp.getFileById(a.doc).moveTo(carpetaDrive(a.ca));
        }
        if (viejo.doc && viejo.tab) quitarPestana_(viejo.doc, viejo.tab);
        else if (viejo.doc && viejo.doc !== a.doc) { const f = obtenerPorId_(viejo.doc, x => DriveApp.getFileById(x)); if (f) f.setTrashed(true); }
        a.huella = huella_(bloques);
      } else if (a.tab) {
        // en su pestaña: título y contenido
        if (prev && prev.ti !== a.ti) renombrarPestana_(a.doc, a.tab, a.ti);
        if (!bloques && prev && prev.v !== a.v) { try { bloques = leerActual(a).b; } catch (e) {} }
        if (bloques) {
          const abierto = abrirPestana_(a.doc, a.tab);
          escribirBloques_(abierto.cuerpo, bloques, null, a.v);
          abierto.doc.saveAndClose();
          a.huella = huella_(bloques);
        }
      } else {
        // Doc propio: el nombre del archivo y el título de arriba siguen al apunte
        const archivo = DriveApp.getFileById(a.doc);
        if (archivo.getName() !== a.ti) archivo.setName(a.ti);
        if (prev && prev.ca !== a.ca) archivo.moveTo(carpetaDrive(a.ca));
        if (bloques || (prev && (prev.ti !== a.ti || prev.v !== a.v))) {
          const doc = DocumentApp.openById(a.doc);
          if (!bloques) bloques = leerBloques_(doc.getBody()).b;
          escribirBloques_(doc.getBody(), bloques, a.ti, a.v);
          doc.saveAndClose();
          a.huella = huella_(bloques);
        }
      }
      a.escrito = Date.now();
    } catch (e) {
      a.error = String(e && e.message || e);
      // el celular lo vuelve a mandar (con su contenido) en la próxima sincronización
      if (entrante[id]) a.t = prev ? prev.t : 0;
    }
  });

  // Apuntes eliminados
  Object.keys(antes).forEach(id => {
    const a = apuntes[id];
    if (!a.borrado) return;
    try {
      if (a.doc && a.tab) quitarPestana_(a.doc, a.tab);
      else if (a.doc) { const f = obtenerPorId_(a.doc, x => DriveApp.getFileById(x)); if (f) f.setTrashed(true); }
    } catch (e) {}
  });

  // Lo editado directamente en Google Docs desde la última revisión
  const porDoc = {};
  Object.keys(apuntes).forEach(id => {
    const a = apuntes[id];
    if (a.doc && !a.borrado) (porDoc[a.doc] = porDoc[a.doc] || []).push(id);
  });
  const desde = Number(PROPS.getProperty('APUNTES_REVISADO') || 0);
  const ahora = Date.now();
  if (Object.keys(porDoc).length) {
    try {
      const fecha = Utilities.formatDate(new Date(Math.max(0, desde - 60000)), 'UTC', "yyyy-MM-dd'T'HH:mm:ss");
      const it = DriveApp.searchFiles('modifiedDate > "' + fecha + '" and mimeType = "application/vnd.google-apps.document" and trashed = false');
      while (it.hasNext()) {
        const f = it.next();
        const ids = porDoc[f.getId()];
        if (!ids) continue;
        const doc = DocumentApp.openById(f.getId());
        ids.forEach(id => {
          const a = apuntes[id];
          if (entrante[id]) return;   // recién escrito desde el celular
          try {
            const leido = leerBloques_(cuerpoDe_(doc, a.tab));
            const tituloDocs = a.tab ? doc.getTab(a.tab).getTitle() : (leido.titulo || f.getName());
            const h = huella_(leido.b);
            // una pestaña que aparece vacía casi siempre es un error de Docs: no se borra el apunte del celular
            if (h !== a.huella && bloquesVacios_(leido.b) && a.huella && a.huella !== huella_([])) return;
            const cambioTitulo = tituloDocs && tituloDocs !== a.ti && tituloDocs !== 'Sin apuntes';
            if (h !== a.huella || cambioTitulo) {
              if (h !== a.huella) contenidos[id] = leido.b;
              if (cambioTitulo) { a.ti = tituloDocs; if (!a.tab && f.getName() !== a.ti) f.setName(a.ti); }
              a.huella = h;
              a.t = Math.max(a.t + 1, Date.now());
              a.escrito = a.t;
            }
          } catch (e) {}
        });
      }
    } catch (e) { /* si Drive está lento, se reintenta */ }
  }
  PROPS.setProperty('APUNTES_REVISADO', String(ahora));

  // Contenido que le falta al celular (otro dispositivo lo cambió)
  const conocidos = d.conocidos || {};
  Object.keys(apuntes).forEach(id => {
    const a = apuntes[id];
    if (a.borrado || contenidos[id] || !a.doc || entrante[id]) return;
    if ((conocidos[id] || 0) < a.t) {
      try {
        const b = leerActual(a).b;
        if (!(bloquesVacios_(b) && a.huella && a.huella !== huella_([]))) contenidos[id] = b;
      } catch (e) {}
    }
  });

  // ---------- guardar índices ----------
  const limite = Date.now() - 90 * 24 * 3600 * 1000;
  escribirTabla_(hC, COLUMNAS_CARPETAS.length, Object.keys(carpetas)
    .filter(id => !(carpetas[id].borrado && carpetas[id].t < limite))
    .map(id => { const c = carpetas[id]; return [id, c.n, c.c, c.tipo, c.padre, c.o, c.drive, c.t, c.borrado, c.modo, c.doc, c.menu]; }));
  escribirTabla_(hA, COLUMNAS_APUNTES.length, Object.keys(apuntes)
    .filter(id => !(apuntes[id].borrado && apuntes[id].t < limite))
    .map(id => { const a = apuntes[id]; return [id, a.ti, a.ca, a.o, a.v, a.doc, a.t, a.escrito, a.borrado, a.tab, a.huella]; }));

  const respC = {}, respA = {}, errores = {};
  Object.keys(carpetas).forEach(id => { const c = carpetas[id]; respC[id] = c.borrado ? { borrado: true, t: c.t } : { n: c.n, c: c.c, tipo: c.tipo, padre: c.padre, o: c.o, modo: c.modo, menu: c.menu, t: c.t }; });
  Object.keys(apuntes).forEach(id => {
    const a = apuntes[id];
    respA[id] = a.borrado ? { borrado: true, t: a.t } : { ti: a.ti, ca: a.ca, o: a.o, v: a.v, doc: a.doc, tab: a.tab, t: a.t };
    if (a.error) errores[id] = a.error;
  });
  return { carpetas: respC, apuntes: respA, contenidos: contenidos, errores: errores };
}

/**
 * Bloques: [{ t: 'p' | 'h' (Título 2) | 'h3' (Título 3) | 'ul' | 'ol', r: [[texto, 'bif']] }]
 * b = negrita, i = cursiva; color f/r/l/d/p/m (fucsia, rosa, lila, denim, polar, menta);
 * tamaño s (pequeña) o g (grande); t = minuto del video. Si viene titulo, va arriba con estilo "Título".
 */

// Citas dentro del texto: un "run" con sus datos en el tercer elemento.
//   bíblica  ["Mateo 11:28", "c", { v, x }]  → en Docs: «Mateo 11:28 (NTV): “texto”» dentro de la frase
//   de autor ["C. S. Lewis", "a", { x, l, id, lu, p, c }] → en Docs: el nombre en la frase y la cita en un párrafo
//   aparte, justo después: «“texto” — C. S. Lewis» (con el libro enlazado si viene de Libros)
const URL_AUTOR_ = 'https://michipirichi.github.io/miDiario/#cita-autor';
function datosCita_(o) { const d = {}; if (o.v) d.v = String(o.v); d.x = String(o.x || ''); return d; }
function datosAutor_(o) {
  const d = { x: String(o.x || '') };
  ['l', 'id', 'lu', 'p'].forEach(k => { if (o[k]) d[k] = String(o[k]); });
  if (Number(o.c)) d.c = Number(o.c);
  return d;
}
// los apuntes antiguos tienen la cita como bloque aparte
function normalizarBloques_(bloques) {
  return (bloques || []).map(b => {
    const x = (b.r || []).map(r => r[0]).join('');
    if (b.t === 'c') return { t: 'p', r: [[String(b.ref || 'Cita'), 'c', datosCita_({ v: b.v, x: x })]] };
    if (b.t === 'q') return { t: 'p', r: [[String(b.l || 'Libro'), 'a', datosAutor_({ x: x, l: b.l, id: b.id, lu: b.lu, c: b.c, p: b.p })]] };
    return b;
  });
}
const textoRun_ = (r) => r[1] === 'c' && r[2] ? r[0] + (r[2].v ? ' (' + r[2].v + ')' : '') + ': “' + (r[2].x || '') + '”' : String(r[0] || '');

function escribirBloques_(cuerpo, bloques, titulo, video) {
  bloques = normalizarBloques_(bloques);
  const idVideo = idYouTube_(video);
  cuerpo.clear();
  const H = DocumentApp.ParagraphHeading;
  let primero = true;
  const parrafo = (texto) => {
    if (primero) { primero = false; const p = cuerpo.getParagraphs()[0]; p.setText(texto); return p; }
    return cuerpo.appendParagraph(texto);
  };
  if (titulo) {
    const p = parrafo(titulo);
    p.setHeading(H.TITLE);
  }
  (bloques || []).forEach(bl => {
    const texto = (bl.r || []).map(textoRun_).join('');
    let p;
    if (bl.t === 'ul' || bl.t === 'ol') {
      p = cuerpo.appendListItem(texto || ' ');
      p.setGlyphType(bl.t === 'ol' ? DocumentApp.GlyphType.NUMBER : DocumentApp.GlyphType.BULLET);
    } else {
      p = parrafo(texto);
    }
    if (p.setHeading) p.setHeading(bl.t === 'h' ? H.HEADING2 : bl.t === 'h3' ? H.HEADING3 : H.NORMAL);
    const AL = DocumentApp.HorizontalAlignment;
    if (p.setAlignment) p.setAlignment(bl.al === 'c' ? AL.CENTER : bl.al === 'r' ? AL.RIGHT : bl.al === 'j' ? AL.JUSTIFY : AL.LEFT);
    if (!texto) return;
    const tx = p.editAsText();
    tx.setBold(false); tx.setItalic(false); tx.setForegroundColor(null);
    const esTitulo = bl.t === 'h' || bl.t === 'h3';
    if (!esTitulo) tx.setFontSize(TAMANOS_.n);
    let pos = 0;
    const autores = [];
    (bl.r || []).forEach((run) => {
      let [x, fl] = run;
      if (fl === 'c' && run[2]) {
        // cita bíblica: la referencia es enlace rosado; la versión, chica y gris; el texto, en cursiva
        const d = run[2], largo = textoRun_(run).length, finRef = pos + x.length - 1;
        tx.setBold(pos, pos + largo - 1, false);
        tx.setLinkUrl(pos, finRef, enlaceCita_(x, d.v));
        tx.setItalic(pos, finRef, true); tx.setUnderline(pos, finRef, true); tx.setForegroundColor(pos, finRef, COLOR_REF_CITA);
        if (d.v) { const fv = finRef + d.v.length + 3; tx.setForegroundColor(finRef + 1, fv, COLOR_VERSION_CITA); if (!esTitulo) tx.setFontSize(finRef + 1, fv, TAMANOS_.s); }
        tx.setItalic(pos + largo - (d.x || '').length - 2, pos + largo - 1, true);
        pos += largo;
        return;
      }
      if (fl === 'a' && run[2]) {
        // cita de un autor: el nombre en la frase; la cita va en el párrafo de abajo
        const fin = pos + x.length - 1;
        tx.setLinkUrl(pos, fin, URL_AUTOR_);
        tx.setItalic(pos, fin, true); tx.setUnderline(pos, fin, true); tx.setBold(pos, fin, false);
        tx.setForegroundColor(pos, fin, COLORES_SUBRAYADO_[Number(run[2].c) || 0] || COLOR_REF_CITA);
        autores.push([x, run[2]]);
        pos = fin + 1;
        return;
      }
      if (!x) return;
      const fin = pos + x.length - 1;
      fl = fl || '';
      if (fl.indexOf('b') >= 0) tx.setBold(pos, fin, true);
      if (fl.indexOf('i') >= 0) tx.setItalic(pos, fin, true);
      const col = fl.split('').filter(ch => COLORES_TEXTO_[ch])[0];
      if (col) tx.setForegroundColor(pos, fin, COLORES_TEXTO_[col]);
      if (!esTitulo && fl.indexOf('s') >= 0) tx.setFontSize(pos, fin, TAMANOS_.s);
      if (!esTitulo && fl.indexOf('g') >= 0) tx.setFontSize(pos, fin, TAMANOS_.g);
      if (fl.indexOf('t') >= 0 && video) tx.setLinkUrl(pos, fin, /^libro:/.test(video)
        ? 'https://drive.google.com/file/d/' + encodeURIComponent(video.slice(6)) + '/view#t=' + encodeURIComponent(x)   // marca de página del libro
        : enlaceMinuto_(video, idVideo, segundos_(x)));   // marca de minuto
      pos = fin + 1;
    });
    autores.forEach(([nombre, d]) => {
      const cuerpoQ = '“' + (d.x || '') + '”';
      const libro = d.id ? String(d.l || 'Libro') : '';
      const quien = d.id && nombre === d.l ? '' : nombre;
      const lugar = d.id && d.lu ? ' · ' + d.lu : '';
      const q = cuerpo.appendParagraph(cuerpoQ + ' — ' + quien + (quien && libro ? ', ' : '') + libro + lugar);
      q.setHeading(H.NORMAL);
      q.setIndentStart(18); q.setIndentFirstLine(18);
      const t2 = q.editAsText();
      t2.setBold(false); t2.setItalic(false); t2.setUnderline(false); t2.setFontSize(TAMANOS_.n); t2.setForegroundColor(null);
      t2.setItalic(0, cuerpoQ.length - 1, true);
      let i = cuerpoQ.length;
      t2.setForegroundColor(i, i + 2, COLOR_VERSION_CITA);
      i += 3;
      if (quien) { t2.setLinkUrl(i, i + quien.length - 1, URL_AUTOR_); t2.setForegroundColor(i, i + quien.length - 1, COLOR_VERSION_CITA); t2.setUnderline(i, i + quien.length - 1, false); i += quien.length + (libro ? 2 : 0); }
      if (libro) {
        const fL = i + libro.length - 1;
        t2.setLinkUrl(i, fL, enlaceLibro_(d)); t2.setItalic(i, fL, true); t2.setUnderline(i, fL, true);
        t2.setForegroundColor(i, fL, COLORES_SUBRAYADO_[Number(d.c) || 0] || COLOR_REF_CITA);
        if (lugar) { t2.setForegroundColor(fL + 1, fL + lugar.length, COLOR_VERSION_CITA); t2.setFontSize(fL + 1, fL + lugar.length, TAMANOS_.s); }
      }
    });
  });
  // si el apunte empieza con una lista, queda un párrafo vacío arriba: se quita
  const c0 = cuerpo.getChild(0);
  if (cuerpo.getNumChildren() > 1 && c0.getType() === DocumentApp.ElementType.PARAGRAPH && !c0.asParagraph().getText()) c0.removeFromParent();
}

function idYouTube_(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/);
  return m ? m[1] : null;
}
// YouTube abre en ese segundo; en Drive y Facebook el enlace abre el video (el minuto queda anotado en el enlace)
function enlaceMinuto_(video, idYT, seg) {
  if (idYT) return 'https://youtu.be/' + idYT + '?t=' + seg;
  return String(video).replace(/#.*$/, '') + '#t=' + seg;
}
// Enlace para leer la cita en BibleGateway, en la versión que se citó (la RV 1909 allí se llama RVA)
function enlaceCita_(ref, ver) {
  const v = !ver || ver === 'RV 1909' ? 'RVA' : String(ver).replace(/\s+/g, '');
  return 'https://www.biblegateway.com/passage/?search=' + encodeURIComponent(ref) + '&version=' + encodeURIComponent(v);
}
function segundos_(texto) {
  return String(texto).trim().split(':').map(Number).reduce((s, n) => s * 60 + (n || 0), 0);
}

/**
 * Importar: un Google Doc (por su link) o un archivo .docx / .doc que manda el celular.
 * El archivo se convierte a Google Doc con la API de Drive, se lee y la copia temporal va a la papelera.
 * Cualquier texto de color se trae con el color más parecido de la paleta.
 */
function importarApunte_(d) {
  if (d.enlace) {
    const id = idDeEnlace_(d.enlace);
    if (!id) throw new Error('No reconozco ese enlace de Google Docs.');
    let doc;
    try { doc = DocumentApp.openById(id); } catch (e) { throw new Error('No pude abrir ese documento.'); }
    const l = leerBloques_(doc.getBody(), true);
    return { titulo: l.titulo || doc.getName(), b: l.b };
  }
  if (!d.datos) throw new Error('No llegó el archivo.');
  const bytes = Utilities.base64Decode(d.datos);
  const tipo = d.tipo || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const meta = { name: 'Importando – ' + (d.nombre || 'apunte'), mimeType: 'application/vnd.google-apps.document',
    parents: [PROPS.getProperty('CARPETA_ID')] };
  const limite = 'midiario' + Date.now();
  const antes = Utilities.newBlob('--' + limite + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
    '\r\n--' + limite + '\r\nContent-Type: ' + tipo + '\r\n\r\n').getBytes();
  const despues = Utilities.newBlob('\r\n--' + limite + '--').getBytes();
  const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'post', contentType: 'multipart/related; boundary=' + limite,
    payload: antes.concat(bytes, despues),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (r.getResponseCode() >= 300) throw new Error('Drive no pudo convertir el archivo (' + r.getResponseCode() + ').');
  const idTemp = JSON.parse(r.getContentText()).id;
  try {
    const l = leerBloques_(DocumentApp.openById(idTemp).getBody(), true);
    return { titulo: l.titulo || String(d.nombre || 'Apunte').replace(/\.[^.]+$/, ''), b: l.b };
  } finally {
    try { DriveApp.getFileById(idTemp).setTrashed(true); } catch (e) {}
  }
}

/** Devuelve { b: bloques, titulo } — el título es el primer párrafo con estilo "Título", si existe. */
function leerBloques_(cuerpo, cualquierColor) {
  const H = DocumentApp.ParagraphHeading;
  const bloques = [], autoresPendientes = [];
  let titulo = '';
  for (let i = 0; i < cuerpo.getNumChildren(); i++) {
    const el = cuerpo.getChild(i);
    const tipo = el.getType();
    let t = 'p';
    if (tipo === DocumentApp.ElementType.LIST_ITEM) {
      const g = el.asListItem().getGlyphType();
      t = (g === DocumentApp.GlyphType.NUMBER || g === DocumentApp.GlyphType.LATIN_LOWER || g === DocumentApp.GlyphType.LATIN_UPPER ||
           g === DocumentApp.GlyphType.ROMAN_LOWER || g === DocumentApp.GlyphType.ROMAN_UPPER) ? 'ol' : 'ul';
    } else if (tipo === DocumentApp.ElementType.PARAGRAPH) {
      const h = el.asParagraph().getHeading();
      if (h === H.TITLE) { if (!titulo && !bloques.length) { titulo = el.asParagraph().getText().trim(); continue; } }
      if (h === H.HEADING1 || h === H.HEADING2) t = 'h';
      else if (h !== H.NORMAL && h !== H.SUBTITLE) t = 'h3';   // Título 3, 4…: subtítulo
    } else {
      continue;   // tablas, imágenes, etc.: la app no las muestra
    }
    const tx = el.editAsText();
    const texto = tx.getText();
    // ¿es el párrafo de una cita de autor? («“texto” — Nombre», o «— Libro · lugar» con el libro enlazado a Drive)
    if (t === 'p' && /^[“"]/.test(texto) && texto.indexOf('” — ') > 0) {
      const k = texto.lastIndexOf('” — '), ini = k + 4, src = texto.slice(ini);
      let iL = -1, fL = -1, url = '', marca = false;
      for (let j = ini; j < texto.length; j++) {
        const u = String(tx.getLinkUrl(j) || '');
        if (/drive\.google\.com\/file\/d\//.test(u)) { if (iL < 0) { iL = j; url = u; } fL = j; }
        else if (u.indexOf('#cita-autor') >= 0) marca = true;
      }
      if (iL >= 0 || marca) {
        const d = { x: texto.slice(1, k) };
        let nombre = src.trim();
        if (iL >= 0) {
          const m = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
          const datos = {};
          decodeURIComponent(url.split('#midiario=')[1] || '').split('&').forEach(par => { const i = par.indexOf(':'); if (i > 0) datos[par.slice(0, i)] = par.slice(i + 1); });
          d.l = texto.slice(iL, fL + 1); d.id = m ? m[1] : ''; d.c = Number(datos.c) || 0; d.p = datos.p || '';
          d.lu = texto.slice(fL + 1).replace(/^\s*·\s*/, '').trim();
          nombre = texto.slice(ini, iL).replace(/,\s*$/, '').trim() || d.l;
        }
        if (autoresPendientes.length) {
          const dueño = autoresPendientes.shift();
          Object.assign(dueño, d);
        } else {
          bloques.push({ t: 'p', r: [[nombre, 'a', d]] });
        }
        continue;
      }
    }
    const r = [];
    if (texto) {
      const cortes = tx.getTextAttributeIndices();
      let salto = 0;   // hasta dónde ya se leyó (una cita bíblica ocupa varios tramos)
      cortes.forEach((ini0, j) => {
        const fin = j + 1 < cortes.length ? cortes[j + 1] : texto.length;
        if (fin <= salto) return;
        const ini = Math.max(ini0, salto);
        const enlace = String(tx.getLinkUrl(ini) || '');
        if (/biblegateway\.com\/passage/.test(enlace) && ini === ini0) {
          // cita bíblica: «Ref (Versión): “texto”»
          const ref = texto.slice(ini, fin);
          const resto = texto.slice(fin);
          const mv = resto.match(/^ \(([^)]{1,15})\)/);
          let ver = mv ? mv[1] : decodeURIComponent((enlace.match(/[?&]version=([^&]+)/) || [])[1] || '');
          if (ver === 'RVA') ver = 'RV 1909';
          const tras = resto.slice(mv ? mv[0].length : 0);
          const mx = tras.match(/^:\s*[“"]([\s\S]*?)[”"]/);
          r.push([ref, 'c', datosCita_({ v: ver, x: mx ? mx[1] : '' })]);
          salto = fin + (mv ? mv[0].length : 0) + (mx ? mx[0].length : 0);
          return;
        }
        if (enlace.indexOf('#cita-autor') >= 0) {
          const d = { x: '' };
          r.push([texto.slice(ini, fin), 'a', d]);
          autoresPendientes.push(d);
          return;
        }
        const col = String(tx.getForegroundColor(ini) || '').toLowerCase();
        const esMinuto = (/(youtu|facebook\.com|fb\.watch|drive\.google)/.test(enlace) && /[?&#]t=\d+/.test(enlace)) ||
          /drive\.google\.com\/file\/d\/[^#]+\/view#t=/.test(enlace);   // minuto del video o página del libro
        const tam = t !== 'p' && t !== 'ul' && t !== 'ol' ? null : tx.getFontSize(ini);
        const fl = esMinuto ? 't' : (tx.isBold(ini) ? 'b' : '') + (tx.isItalic(ini) ? 'i' : '') + letraColor_(col, cualquierColor) +
          (tam && tam <= 9.5 ? 's' : tam && tam >= 13 ? 'g' : '');
        const x = texto.slice(ini, fin);
        const ult = r[r.length - 1];
        if (ult && ult[1] === fl && !ult[2]) ult[0] += x; else r.push([x, fl]);
      });
    }
    const b = { t: t, r: r };
    try {
      const AL = DocumentApp.HorizontalAlignment;
      const al = (tipo === DocumentApp.ElementType.LIST_ITEM ? el.asListItem() : el.asParagraph()).getAlignment();
      if (al === AL.CENTER) b.al = 'c'; else if (al === AL.RIGHT) b.al = 'r'; else if (al === AL.JUSTIFY) b.al = 'j';
    } catch (e) {}
    bloques.push(b);
  }
  // los datos de las citas de autor quedan en el mismo orden que escribe el celular
  bloques.forEach(b => (b.r || []).forEach(r => { if (r[1] === 'a') r[2] = datosAutor_(r[2]); }));
  return { b: bloques, titulo: titulo };
}

/* =====================================================================
 * 10) CALENDARIO, RAMOS Y HORARIO
 *    Los eventos viven en Google Calendar. Si un evento es una prueba o una
 *    entrega, se le guardan etiquetas privadas: miDiario.tipo, miDiario.ramo
 *    y miDiario.nota (la nota se agrega después de la prueba).
 *    Los ramos y el horario fijo viven en las pestañas "Ramos" y "Horario";
 *    las fechas del semestre, en "Ajustes".
 * ===================================================================== */
const COLUMNAS_RAMOS = ['Id', 'Nombre', 'Profesor', 'Sala', 'Color', 'Actualizado', 'Borrado', 'Código malla'];
const COLUMNAS_HORARIO = ['Id', 'Ramo', 'Día', 'Inicio', 'Fin', 'Sala', 'Actualizado', 'Borrado'];
const ETIQUETAS_ = ['tipo', 'ramo', 'nota'];

function listarCalendarios_() {
  const principal = CalendarApp.getDefaultCalendar().getId();
  return CalendarApp.getAllCalendars().map(c => ({
    id: c.getId(), n: c.getName(), propio: c.isOwnedByMe(), principal: c.getId() === principal
  }));
}

// Cumpleaños: eventos tipo «Cumpleaños» de Google Calendar, el calendario de
// cumpleaños de los contactos o eventos cuyo título diga «cumpleaños».
function esCumple_(ev, cal) {
  try { if (CalendarApp.EventType && ev.getEventType() === CalendarApp.EventType.BIRTHDAY) return true; } catch (e) {}
  if (String(cal).indexOf('#contacts@') >= 0) return true;
  return /cumplea[ñn]os|birthday/i.test(ev.getTitle() || '');
}
function nombreCumple_(titulo) {
  return String(titulo || '').replace(/^\s*(cumplea[ñn]os|cumple)\s*(del?\s+)?[:\-–]?\s*/i, '')
    .replace(/[’']s birthday\s*$/i, '').replace(/^\s*birthday\s*[:\-–]?\s*/i, '').replace(/^\s*[🎂🎉]\s*/u, '').trim() || String(titulo || '').trim();
}
function cumpleanosHoy_(d) {
  const desde = new Date(Number(d.desde)), hasta = new Date(Number(d.hasta));
  const nombres = [];
  CalendarApp.getAllCalendars().forEach(cal => {
    const id = cal.getId();
    cal.getEvents(desde, hasta).forEach(ev => {
      if (!esCumple_(ev, id)) return;
      const n = nombreCumple_(ev.getTitle());
      if (n && nombres.indexOf(n) < 0) nombres.push(n);
    });
  });
  return { nombres: nombres };
}

function eventoAObjeto_(ev, cal) {
  const todo = ev.isAllDayEvent();
  const o = {
    id: ev.getId(), cal: cal, ti: ev.getTitle(), todo: todo,
    ini: (todo ? ev.getAllDayStartDate() : ev.getStartTime()).getTime(),
    fin: (todo ? ev.getAllDayEndDate() : ev.getEndTime()).getTime(),   // en eventos de todo el día, el fin es el día siguiente
    lugar: ev.getLocation() || '', desc: ev.getDescription() || '', rec: ev.isRecurringEvent()
  };
  ETIQUETAS_.forEach(k => { const v = ev.getTag('miDiario.' + k); if (v) o[k] = v; });
  if (todo && esCumple_(ev, cal)) o.cumple = true;
  return o;
}

function eventosCalendario_(d) {
  const desde = new Date(Number(d.desde)), hasta = new Date(Number(d.hasta));
  const ids = (d.calendarios && d.calendarios.length) ? d.calendarios : CalendarApp.getAllCalendars().map(c => c.getId());
  const eventos = [];
  ids.forEach(id => {
    const cal = CalendarApp.getCalendarById(id);
    if (!cal) return;
    cal.getEvents(desde, hasta).forEach(ev => eventos.push(eventoAObjeto_(ev, id)));
  });
  return { eventos: eventos };
}

function guardarEvento_(d) {
  const cal = CalendarApp.getCalendarById(d.cal);
  if (!cal) throw new Error('No encontré ese calendario.');
  let ev = null;
  if (d.id) {
    const calAntes = CalendarApp.getCalendarById(d.calAnterior || d.cal);
    ev = calAntes ? calAntes.getEventById(d.id) : null;
    if (!ev) throw new Error('Ese evento ya no existe en Google Calendar.');
    if (ev.isRecurringEvent()) throw new Error('Este evento se repite: edítalo en Google Calendar.');
    if (d.calAnterior && d.calAnterior !== d.cal) { ev.deleteEvent(); ev = null; }   // cambio de calendario
  }
  const ini = new Date(Number(d.ini)), fin = new Date(Number(d.fin));
  if (!(fin > ini)) throw new Error('La hora de término debe ser después del inicio.');
  const opciones = { location: d.lugar || '', description: d.desc || '' };
  const titulo = String(d.ti || 'Sin título').slice(0, 200);
  if (!ev) {
    ev = d.todo ? cal.createAllDayEvent(titulo, ini, fin, opciones) : cal.createEvent(titulo, ini, fin, opciones);
  } else {
    ev.setTitle(titulo);
    ev.setLocation(opciones.location);
    ev.setDescription(opciones.description);
    if (d.todo) ev.setAllDayDates(ini, fin); else ev.setTime(ini, fin);
  }
  ETIQUETAS_.forEach(k => {
    if (d[k] != null && d[k] !== '') ev.setTag('miDiario.' + k, String(d[k]));
    else { try { ev.deleteTag('miDiario.' + k); } catch (e) {} }
  });
  return { evento: eventoAObjeto_(ev, d.cal) };
}

function borrarEvento_(d) {
  const cal = CalendarApp.getCalendarById(d.cal);
  const ev = cal ? cal.getEventById(d.id) : null;
  if (!ev) return { borrado: false };
  if (ev.isRecurringEvent()) throw new Error('Este evento se repite: bórralo en Google Calendar.');
  ev.deleteEvent();
  return { borrado: true };
}

/** Mezcla una tabla con lo que manda el celular (gana lo más reciente) y la reescribe. */
function mezclarTabla_(hoja, columnas, entrantes, deFila, aFila, limpiar) {
  actualizarEncabezado_(hoja, columnas);
  const actual = {};
  leerTabla_(hoja, columnas.length).forEach(f => { if (f[0]) actual[f[0]] = deFila(f); });
  Object.keys(entrantes || {}).forEach(id => {
    const x = entrantes[id];
    if (actual[id] && (x.t || 0) <= (actual[id].t || 0)) return;
    actual[id] = x.borrado ? { borrado: true, t: Number(x.t) || Date.now() } : limpiar(x);
  });
  const limite = Date.now() - 90 * 24 * 3600 * 1000;
  Object.keys(actual).forEach(id => { if (actual[id].borrado && actual[id].t < limite) delete actual[id]; });
  escribirTabla_(hoja, columnas.length, Object.keys(actual).map(id => aFila(id, actual[id])));
  return actual;
}

function sincronizarHorario_(d) {
  const libro = abrirLibro_();
  const hora = v => { const m = String(v || '').match(/^(\d{1,2}):(\d{2})/); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : (v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm') : ''); };
  const ramos = mezclarTabla_(libro.getSheetByName('Ramos'), COLUMNAS_RAMOS, d.ramos,
    f => esVerdad_(f[6]) ? { borrado: true, t: Number(f[5]) || 0 } : { n: String(f[1]), prof: String(f[2] || ''), sala: String(f[3] || ''), c: Number(f[4]) || 0, t: Number(f[5]) || 0, cod: String(f[7] || '') },
    (id, r) => [id, r.n || '', r.prof || '', r.sala || '', r.c || 0, r.t || 0, !!r.borrado, r.cod || ''],
    x => ({ n: String(x.n || 'Ramo').slice(0, 80), prof: String(x.prof || '').slice(0, 80), sala: String(x.sala || '').slice(0, 40), c: Number(x.c) || 0, t: Number(x.t) || Date.now(), cod: String(x.cod || '').slice(0, 20) }));
  const bloques = mezclarTabla_(libro.getSheetByName('Horario'), COLUMNAS_HORARIO, d.bloques,
    f => esVerdad_(f[7]) ? { borrado: true, t: Number(f[6]) || 0 } : { ramo: String(f[1]), dia: Number(f[2]) || 0, ini: hora(f[3]), fin: hora(f[4]), sala: String(f[5] || ''), t: Number(f[6]) || 0 },
    (id, b) => [id, b.ramo || '', b.borrado ? '' : b.dia, b.ini || '', b.fin || '', b.sala || '', b.t || 0, !!b.borrado],
    x => ({ ramo: String(x.ramo || ''), dia: Number(x.dia) || 0, ini: hora(x.ini), fin: hora(x.fin), sala: String(x.sala || '').slice(0, 40), t: Number(x.t) || Date.now() }));
  // la columna de horas se guarda como texto para que la hoja no la convierta en fecha
  const hH = libro.getSheetByName('Horario');
  if (hH.getLastRow() > 1) hH.getRange(2, 4, hH.getLastRow() - 1, 2).setNumberFormat('@');
  const ajustes = leerAjustes_(libro);
  let semestre = ajustes.semestre || null;
  if (d.semestre && (!semestre || (d.semestre.t || 0) > (semestre.t || 0))) {
    semestre = { inicio: String(d.semestre.inicio || ''), fin: String(d.semestre.fin || ''), t: Number(d.semestre.t) || Date.now() };
    guardarAjuste_(libro, 'semestre', semestre);
  }
  return { ramos: ramos, bloques: bloques, semestre: semestre };
}

/* =====================================================================
 * 11) LIBROS
 *    Los libros (PDF y EPUB) viven en "Mi Diario/Libros"; cada subcarpeta es
 *    un estante. La pestaña "Libros" guarda el estado de cada uno (por leer,
 *    leyendo, leído), dónde ibas y su portada (una imagen en
 *    "Mi Diario/Portadas de libros").
 *    La app descarga cada libro por partes y lo guarda en el celular.
 * ===================================================================== */
const COLUMNAS_LIBROS = ['Id', 'Título', 'Estado', 'Posición', 'Avance', 'Portada', 'Actualizado'];
const PARTE_LIBRO = 6 * 1024 * 1024;   // 6 MB por pedido (en base64 son unos 8 MB)

function subcarpeta_(prop, nombre) {
  let c = obtenerPorId_(PROPS.getProperty(prop), id => DriveApp.getFolderById(id));
  if (c && c.isTrashed()) c = null;
  if (!c) {
    const madre = DriveApp.getFolderById(PROPS.getProperty('CARPETA_ID'));
    const ya = madre.getFoldersByName(nombre);
    c = ya.hasNext() ? ya.next() : madre.createFolder(nombre);
    PROPS.setProperty(prop, c.getId());
  }
  return c;
}
const carpetaLibros_ = () => subcarpeta_('LIBROS_ID', 'Libros');
const carpetaPortadas_ = () => subcarpeta_('PORTADAS_ID', 'Portadas de libros');

function tipoLibro_(f) {
  const n = f.getName().toLowerCase(), m = f.getMimeType();
  if (m === 'application/pdf' || /\.pdf$/.test(n)) return 'pdf';
  if (m === 'application/epub+zip' || /\.epub$/.test(n)) return 'epub';
  return '';
}

// Recorre la carpeta Libros: los archivos sueltos no tienen estante; los de una subcarpeta
// (o más adentro) quedan en el estante con el nombre de esa subcarpeta.
function listarArchivosLibros_() {
  const raiz = carpetaLibros_();
  const libros = [], estantes = [];
  const agregar = (carpeta, estante) => {
    const fs = carpeta.getFiles();
    while (fs.hasNext()) {
      const f = fs.next();
      const tipo = tipoLibro_(f);
      if (!tipo) continue;
      libros.push({ id: f.getId(), n: f.getName().replace(/\.(pdf|epub)$/i, ''), tipo: tipo, tam: f.getSize(),
        estante: estante, mod: f.getLastUpdated().getTime() });
    }
    const cs = carpeta.getFolders();
    while (cs.hasNext()) {
      const c = cs.next();
      const est = estante || c.getName();
      if (!estante) estantes.push(est);
      agregar(c, est);
    }
  };
  agregar(raiz, '');
  estantes.sort((a, b) => a.localeCompare(b, 'es'));
  return { libros: libros, estantes: estantes, carpeta: raiz.getUrl() };
}

function sincronizarLibros_(d) {
  const libro = abrirLibro_();
  const hoja = asegurarHoja_(libro, 'Libros', COLUMNAS_LIBROS, [200, 260, 90, 200, 70, 200, 130]);
  const archivos = listarArchivosLibros_();
  const titulos = {};
  archivos.libros.forEach(l => titulos[l.id] = l.n);
  const estados = mezclarTabla_(hoja, COLUMNAS_LIBROS, d.estados,
    f => ({ estado: String(f[2] || 'porleer'), pos: String(f[3] || ''), av: Number(f[4]) || 0, portada: String(f[5] || ''), t: Number(f[6]) || 0 }),
    (id, e) => [id, titulos[id] || '', e.estado || 'porleer', e.pos || '', e.av || 0, e.portada || '', e.t || 0],
    x => ({ estado: ['porleer', 'leyendo', 'leido'].indexOf(x.estado) >= 0 ? x.estado : 'porleer', pos: String(x.pos || '').slice(0, 500),
            av: Math.max(0, Math.min(1, Number(x.av) || 0)), portada: String(x.portada || ''), t: Number(x.t) || Date.now() }));
  return { libros: archivos.libros, estantes: archivos.estantes, estados: estados, carpeta: archivos.carpeta };
}

function archivoLibro_(id) {
  const f = obtenerPorId_(id, x => DriveApp.getFileById(x));
  if (!f || f.isTrashed() || !tipoLibro_(f)) throw new Error('No encontré ese libro en Drive.');
  return f;
}

// Devuelve una parte del archivo en base64 (así pasan libros de hasta ~50 MB)
function descargarLibro_(d) {
  const f = archivoLibro_(d.id);
  const bytes = f.getBlob().getBytes();
  const partes = Math.max(1, Math.ceil(bytes.length / PARTE_LIBRO));
  const i = Math.max(0, Math.min(partes - 1, Number(d.parte) || 0));
  const trozo = bytes.slice(i * PARTE_LIBRO, (i + 1) * PARTE_LIBRO);
  return { partes: partes, total: bytes.length, parte: i, datos: Utilities.base64Encode(trozo) };
}

// Portada subida desde la app (ya achicada a JPEG). Si había otra, va a la papelera.
function guardarPortada_(d) {
  if (d.anterior) { const v = obtenerPorId_(d.anterior, x => DriveApp.getFileById(x)); if (v) v.setTrashed(true); }
  if (d.quitar) return { portada: '' };
  if (!d.imagen) throw new Error('Falta la imagen.');
  const bytes = Utilities.base64Decode(d.imagen);
  if (bytes.length > 2 * 1024 * 1024) throw new Error('La imagen es muy grande.');
  const blob = Utilities.newBlob(bytes, d.mime || 'image/jpeg', 'Portada – ' + String(d.titulo || d.id).slice(0, 80) + '.jpg');
  const f = carpetaPortadas_().createFile(blob);
  return { portada: f.getId() };
}

function leerPortada_(d) {
  const f = obtenerPorId_(d.portada, x => DriveApp.getFileById(x));
  if (!f || f.isTrashed()) return { datos: '' };
  const b = f.getBlob();
  return { datos: Utilities.base64Encode(b.getBytes()), mime: b.getContentType() };
}

// Cambia un libro de estante (mueve el archivo a esa subcarpeta; '' = sin estante)
function moverLibro_(d) {
  const f = archivoLibro_(d.id);
  const raiz = carpetaLibros_();
  let destino = raiz;
  const nombre = String(d.estante || '').trim();
  if (nombre) {
    const ya = raiz.getFoldersByName(nombre);
    destino = ya.hasNext() ? ya.next() : raiz.createFolder(nombre.slice(0, 60));
  }
  f.moveTo(destino);
  return { estante: nombre };
}

/* ---------- Finanzas ----------
 * Movimientos (pestaña "Finanzas", una fila por movimiento, fácil de leer en Sheets) y
 * configuración (pestaña "Finanzas ajustes": categorías, gastos fijos, metas y porcentajes, como JSON). */
const COLUMNAS_FINANZAS = ['Id', 'Fecha', 'Tipo', 'Monto', 'Descripción', 'Categoría', 'Cuenta', 'Hacia', 'Detalles', 'Actualizado', 'Borrado'];
const COLUMNAS_FIN_AJUSTES = ['Id', 'Datos', 'Actualizado', 'Borrado'];
function sincronizarFinanzas_(d) {
  const libro = abrirLibro_();
  const hM = asegurarHoja_(libro, 'Finanzas', COLUMNAS_FINANZAS, [120, 95, 90, 90, 220, 110, 90, 90, 160, 130, 70]);
  const fecha = v => v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v || '').slice(0, 10);
  const movs = mezclarTabla_(hM, COLUMNAS_FINANZAS, d.movs,
    f => {
      if (esVerdad_(f[10])) return { borrado: true, t: Number(f[9]) || 0 };
      let extra = {};
      try { extra = JSON.parse(f[8] || '{}'); } catch (e) {}
      return Object.assign(extra, { f: fecha(f[1]), tipo: String(f[2]), monto: Number(f[3]) || 0, desc: String(f[4] || ''), cat: String(f[5] || ''),
        cuenta: String(f[6] || ''), hacia: String(f[7] || ''), t: Number(f[9]) || 0 });
    },
    (id, m) => {
      if (m.borrado) return [id, '', '', '', '', '', '', '', '', m.t || 0, true];
      const extra = {};
      ['sinDA', 'fijo', 'deuda'].forEach(k => { if (m[k]) extra[k] = m[k]; });
      return [id, m.f || '', m.tipo || '', m.monto || 0, m.desc || '', m.cat || '', m.cuenta || '', m.hacia || '', Object.keys(extra).length ? JSON.stringify(extra) : '', m.t || 0, false];
    },
    x => ({ f: String(x.f || '').slice(0, 10), tipo: ['gasto', 'ingreso', 'transf', 'ajuste'].indexOf(x.tipo) >= 0 ? x.tipo : 'gasto',
            monto: Math.round(Number(x.monto) || 0), desc: String(x.desc || '').slice(0, 120), cat: String(x.cat || '').slice(0, 40),
            cuenta: String(x.cuenta || 'banco').slice(0, 20), hacia: String(x.hacia || '').slice(0, 20), sinDA: !!x.sinDA, fijo: String(x.fijo || '').slice(0, 40), deuda: String(x.deuda || '').slice(0, 40),
            t: Number(x.t) || Date.now() }));
  if (hM.getLastRow() > 1) hM.getRange(2, 2, hM.getLastRow() - 1, 1).setNumberFormat('@');
  const hA = asegurarHoja_(libro, 'Finanzas ajustes', COLUMNAS_FIN_AJUSTES, [140, 500, 130, 70]);
  const ajustes = mezclarTabla_(hA, COLUMNAS_FIN_AJUSTES, d.config,
    f => { if (esVerdad_(f[3])) return { borrado: true, t: Number(f[2]) || 0 }; let x = {}; try { x = JSON.parse(f[1] || '{}'); } catch (e) {} x.t = Number(f[2]) || 0; return x; },
    (id, x) => { const datos = Object.assign({}, x); delete datos.t; delete datos.borrado; return [id, x.borrado ? '' : JSON.stringify(datos), x.t || 0, !!x.borrado]; },
    x => { const l = JSON.parse(JSON.stringify(x)); l.t = Number(x.t) || Date.now(); return l; });
  return { movs: movs, config: ajustes };
}

/* ---------- Universidad ----------
 * Un registro por ramo (código de la malla, o R-<id> para un ramo del horario que no está en la malla):
 * estado, periodo, evaluaciones con su porcentaje y nota, regla del examen. Se guarda como JSON. */
const COLUMNAS_UNIVERSIDAD = ['Ramo', 'Datos', 'Actualizado', 'Borrado'];
function sincronizarUniversidad_(d) {
  const libro = abrirLibro_();
  const hoja = asegurarHoja_(libro, 'Universidad', COLUMNAS_UNIVERSIDAD, [110, 600, 130, 70]);
  const registros = mezclarTabla_(hoja, COLUMNAS_UNIVERSIDAD, d.registros,
    f => {
      if (esVerdad_(f[3])) return { borrado: true, t: Number(f[2]) || 0 };
      let x = {};
      try { x = JSON.parse(f[1] || '{}'); } catch (e) {}
      x.t = Number(f[2]) || 0;
      return x;
    },
    (id, x) => { const datos = Object.assign({}, x); delete datos.t; delete datos.borrado; return [id, x.borrado ? '' : JSON.stringify(datos), x.t || 0, !!x.borrado]; },
    x => {
      const limpio = JSON.parse(JSON.stringify(x));
      if (JSON.stringify(limpio).length > 40000) throw new Error('Un ramo tiene demasiadas evaluaciones.');
      limpio.t = Number(x.t) || Date.now();
      return limpio;
    });
  return { registros: registros };
}

/* ---------- Subrayados de los libros ----------
 * Cada subrayado: libro (id del archivo), color 0-4 (los de la Biblia), texto, comentario,
 * ubicación (JSON: página o capítulo y la posición del texto) y el lugar para mostrar ("Pág. 12"). */
const COLUMNAS_SUBRAYADOS = ['Id', 'Libro', 'Título del libro', 'Color', 'Texto', 'Comentario', 'Ubicación', 'Lugar', 'Actualizado', 'Borrado'];
function sincronizarSubrayados_(d) {
  const libro = abrirLibro_();
  const hoja = asegurarHoja_(libro, 'Subrayados', COLUMNAS_SUBRAYADOS, [150, 200, 200, 60, 360, 260, 160, 110, 130, 70]);
  const subrayados = mezclarTabla_(hoja, COLUMNAS_SUBRAYADOS, d.subrayados,
    f => ({ libro: String(f[1]), ti: String(f[2]), c: Number(f[3]) || 0, x: String(f[4]), com: String(f[5] || ''), pos: String(f[6] || ''), lu: String(f[7] || ''), t: Number(f[8]) || 0 }),
    (id, s) => [id, s.libro, s.ti || '', s.c || 0, s.x || '', s.com || '', s.pos || '', s.lu || '', s.t || 0, false],
    x => ({ libro: String(x.libro || ''), ti: String(x.ti || '').slice(0, 200), c: Math.max(0, Math.min(4, Number(x.c) || 0)), x: String(x.x || '').slice(0, 5000),
            com: String(x.com || '').slice(0, 5000), pos: String(x.pos || '').slice(0, 300), lu: String(x.lu || '').slice(0, 80), t: Number(x.t) || Date.now() }));
  return { subrayados: subrayados };
}

// Agrega una cita de libro al final de un apunte, escribiendo directo en su Doc
function agregarCitaApunte_(d) {
  const hA = abrirLibro_().getSheetByName('Apuntes');
  const filas = leerTabla_(hA, COLUMNAS_APUNTES.length);
  const f = filas.find(x => x[0] === d.id);
  if (!f || esVerdad_(f[8])) throw new Error('No encontré ese apunte.');
  if (!f[5]) throw new Error('Ese apunte todavía no está en Docs: abre Apuntes un momento para que se guarde y vuelve a intentarlo.');
  const q = d.bloque || {};
  const bloque = { t: 'q', l: String(q.l || 'Libro').slice(0, 200), lu: String(q.lu || '').slice(0, 80), id: String(q.id || ''),
    c: Math.max(0, Math.min(4, Number(q.c) || 0)), p: String(q.p || '').slice(0, 100), r: [[String((q.r && q.r[0] && q.r[0][0]) || '').slice(0, 5000), '']] };
  const doc = DocumentApp.openById(String(f[5]));
  const tab = String(f[9] || '');
  const cuerpo = cuerpoDe_(doc, tab);
  const bloques = leerBloques_(cuerpo).b.concat(normalizarBloques_([bloque]));
  escribirBloques_(cuerpo, bloques, tab ? null : String(f[1]), String(f[4] || ''));
  doc.saveAndClose();
  const t = Math.max((Number(f[6]) || 0) + 1, Date.now());
  f[6] = t; f[7] = t; f[10] = huella_(bloques);
  escribirTabla_(hA, COLUMNAS_APUNTES.length, filas);
  return { t: t };
}

/* =====================================================================
 * 9) UTILIDADES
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
  asegurarHoja_(libro, 'Carpetas', COLUMNAS_CARPETAS, [140, 200, 60, 80, 140, 60, 200, 130, 70, 90, 200, 80]);
  asegurarHoja_(libro, 'Apuntes', COLUMNAS_APUNTES, [140, 240, 140, 60, 240, 200, 130, 130, 70, 120, 120]);
  asegurarHoja_(libro, 'Ramos', COLUMNAS_RAMOS, [140, 200, 180, 100, 60, 130, 70]);
  asegurarHoja_(libro, 'Horario', COLUMNAS_HORARIO, [140, 140, 50, 70, 70, 100, 130, 70]);
  asegurarHoja_(libro, 'Libros', COLUMNAS_LIBROS, [200, 260, 90, 200, 70, 200, 130]);
  asegurarHoja_(libro, 'Universidad', COLUMNAS_UNIVERSIDAD, [110, 600, 130, 70]);
  asegurarHoja_(libro, 'Subrayados', COLUMNAS_SUBRAYADOS, [150, 200, 200, 60, 360, 260, 160, 110, 130, 70]);
  asegurarHoja_(libro, 'Frases', COLUMNAS_FRASES, [200, 120, 180, 50, 200, 420, 120, 70, 300, 140, 90, 140, 200, 200]);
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
