// ===== Mi Diario — conexión con el script de Google =====
const Nube = {
  url() { return ((window.MI_DIARIO_CONFIG || {}).scriptUrl || "").trim(); },
  activa() { return !!this.url(); },
  claveGuardada() {
    try { return (JSON.parse(localStorage.getItem("miDiario.sesion")) || {}).clave || ""; }
    catch (e) { return ""; }
  },
  // Envía { clave, accion, datos } y devuelve datos, o lanza un error con mensaje legible
  async llamar(accion, datos, clave) {
    let r;
    try {
      r = await fetch(this.url(), {
        method: "POST",
        // text/plain evita la consulta previa (CORS) que Apps Script no acepta
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ clave: clave || this.claveGuardada(), accion, datos: datos || {} })
      });
    } catch (e) {
      const err = new Error("Sin conexión con Google.");
      err.sinConexion = true;
      throw err;
    }
    let j;
    try { j = await r.json(); } catch (e) { throw new Error("El script no respondió bien. Revisa que esté implementado como aplicación web."); }
    if (!j.ok) throw new Error(j.error || "Error del script.");
    return j.datos;
  }
};
