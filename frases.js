// ===== Mi Diario — frases destacadas de los estudios =====
// Se usa en planes.html (para destacar) y en biblia.html (para la lista de Mis destacados).
// Cada frase: { p: plan, pn: nombre del plan, d: día, dn: número del día, dt: título del día, x: texto, t: fecha }
// Una frase quitada queda como { borrado: true, t } para que se quite también en los otros dispositivos.
const Frases = (function () {
  const CLAVE = "miDiario.frases";
  let datos = leer();
  const oyentes = [];

  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {} }
  const viva = (k) => !!(datos[k] && !datos[k].borrado);

  function alternar(k, info) {
    if (viva(k)) datos[k] = { borrado: true, t: Date.now() };
    else datos[k] = Object.assign({}, info, { t: Date.now() });
    guardar();
    programar();
    return viva(k);
  }
  function lista() {
    return Object.keys(datos).filter(viva).map(k => Object.assign({ k }, datos[k]));
  }

  // ---------- División en frases ----------
  // Corta después de . ! ? … cuando viene un espacio y luego mayúscula, comilla o fin.
  // No corta en abreviaturas cortas (Mr., Jn., v., cap., etc.) ni antes de números (Mr. 1:1).
  const ABREV = /(^|[\s(«"“])(?:[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{0,3}|[a-záéíóúñ]{1,4}|\d+|[IVXLC]+)\.$/;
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
      if (/\.$/.test(antes) && ABREV.test(antes)) continue;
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

  return { viva, alternar, lista, dividir, sincronizar, programar, alCambiar: (f) => oyentes.push(f) };
})();
