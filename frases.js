// ===== Mi Diario — frases destacadas de los estudios =====
// Se usa en planes.html (para destacar) y en biblia.html (para la lista de Mis destacados).
// Cada frase: { p: plan, pn: nombre del plan, d: día, dn: número del día, dt: título del día, x: texto,
//               n: comentario (opcional), doc: id del Google Doc de origen, t: fecha }
// Una frase quitada queda como { borrado: true, t } para que se quite también en los otros dispositivos.
const Frases = (function () {
  const CLAVE = "miDiario.frases";
  let datos = leer();
  const oyentes = [];

  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {} }
  const viva = (k) => !!(datos[k] && !datos[k].borrado);

  const obtener = (k) => (viva(k) ? datos[k] : null);
  // Crea la frase o le cambia datos (por ejemplo, el comentario)
  function poner(k, info) {
    datos[k] = Object.assign({}, viva(k) ? datos[k] : {}, info, { t: Date.now() });
    if (!datos[k].n) delete datos[k].n;
    guardar();
    programar();
  }
  function quitar(k) {
    if (!viva(k)) return;
    datos[k] = { borrado: true, t: Date.now() };
    guardar();
    programar();
  }
  // Cambia la clave de una frase (cuando la división en frases cambia), conservando sus datos
  function mover(viejo, nuevo) {
    if (!viva(viejo) || viva(nuevo)) return;
    const info = Object.assign({}, datos[viejo]);
    datos[viejo] = { borrado: true, t: Date.now() };
    datos[nuevo] = Object.assign(info, { t: Date.now() + 1 });
    guardar();
    programar();
  }
  function lista() {
    return Object.keys(datos).filter(viva).map(k => Object.assign({ k }, datos[k]));
  }

  // ---------- División en frases ----------
  // Corta después de . ! ? … cuando viene un espacio y luego mayúscula, comilla o fin.
  // No corta en abreviaturas cortas (Mr., Jn., v., cap., etc.) ni antes de números (Mr. 1:1).
  const ABREVIATURAS = new Set(["v", "vv", "vs", "cap", "caps", "cf", "comp", "p", "pp", "ej", "lit", "gr", "heb", "ver", "vol",
    "sr", "sra", "srta", "dr", "dra", "núm", "no", "aprox", "ed", "trad", "ibid", "cit", "op", "art", "fig", "pág", "págs"]);
  function esAbreviatura(antes) {
    const m = antes.match(/([A-Za-zÁÉÍÓÚÑáéíóúñ]+)\.$/);
    if (!m) return false;
    const w = m[1];
    return w.length === 1 || ABREVIATURAS.has(w.toLowerCase());   // una sola letra: iniciales como "J. N."
  }
  function dividir(texto) {
    const partes = [];
    let inicio = 0;
    const re = /[.!?…]+["»”’)]*\s+/g;
    let m;
    while ((m = re.exec(texto))) {
      const fin = m.index + m[0].length;
      const antes = texto.slice(inicio, m.index + m[0].trimEnd().length);
      const sigue = texto.slice(fin, fin + 1);
      if (!sigue || /\d/.test(sigue)) continue;
      if (!/[A-ZÁÉÍÓÚÑ¿¡«"“(]/.test(sigue)) continue;
      if (/\.$/.test(antes) && esAbreviatura(antes)) continue;
      partes.push(texto.slice(inicio, fin));
      inicio = fin;
    }
    if (inicio < texto.length) partes.push(texto.slice(inicio));
    return partes;
  }

  // ---------- Respaldo en Google ----------
  let tSync = null, enCurso = false, repetir = false, avisado = false;
  function programar() {
    if (typeof Nube === "undefined" || !Nube.activa()) return;
    clearTimeout(tSync);
    tSync = setTimeout(sincronizar, 1500);
  }
  async function sincronizar(alFallar) {
    if (typeof Nube === "undefined" || !Nube.activa()) return;
    if (enCurso) { repetir = true; return; }
    enCurso = true;
    try {
      const r = await Nube.llamar("frases.sincronizar", { frases: datos });
      const nuevo = r.frases || {};
      Object.keys(datos).forEach(k => { if (!nuevo[k] || (datos[k].t || 0) > (nuevo[k].t || 0)) nuevo[k] = datos[k]; });
      const cambio = JSON.stringify(nuevo) !== JSON.stringify(datos);
      datos = nuevo;
      guardar();
      if (cambio) oyentes.forEach(f => f());
      avisado = false;
    } catch (e) {
      if (!avisado && alFallar) {
        alFallar(e.sinConexion ? "Sin conexión: tus frases se respaldarán después"
          : /desconocida/i.test(e.message) ? "Falta actualizar el script de Google para respaldar las frases"
          : "No se pudieron respaldar las frases");
        avisado = true;
      }
    } finally {
      enCurso = false;
      if (repetir) { repetir = false; programar(); }
    }
  }

  return { viva, obtener, poner, quitar, mover, lista, dividir, sincronizar, programar, alCambiar: (f) => oyentes.push(f) };
})();
