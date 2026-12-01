// ===== Mi Diario — lectura de citas bíblicas en español =====
// Entiende cosas como: "Mr. 1:1-8; 2:1-3; Is. 40:3", "Marcos 1:1—2:12", "1 Co. 13", "Jn 3:16, 18-20"
(function (global) {
  const LIBROS = [
    ["GEN","Génesis",["gn","gen","génesis"]],["EXO","Éxodo",["ex","éx","exo","éxodo"]],["LEV","Levítico",["lv","lev","levítico"]],
    ["NUM","Números",["nm","nu","núm","num","números"]],["DEU","Deuteronomio",["dt","deut","deuteronomio"]],["JOS","Josué",["jos","josué"]],
    ["JDG","Jueces",["jue","jc","jueces"]],["RUT","Rut",["rt","rut"]],["1SA","1 Samuel",["1s","1sa","1sam","1samuel"]],
    ["2SA","2 Samuel",["2s","2sa","2sam","2samuel"]],["1KI","1 Reyes",["1r","1re","1rey","1reyes"]],["2KI","2 Reyes",["2r","2re","2rey","2reyes"]],
    ["1CH","1 Crónicas",["1cr","1cro","1crón","1crónicas"]],["2CH","2 Crónicas",["2cr","2cro","2crón","2crónicas"]],["EZR","Esdras",["esd","esdras"]],
    ["NEH","Nehemías",["neh","nehemías"]],["EST","Ester",["est","ester"]],["JOB","Job",["job"]],
    ["PSA","Salmos",["sal","sl","salmo","salmos"]],["PRO","Proverbios",["pr","pro","prov","proverbios"]],["ECC","Eclesiastés",["ec","ecl","ecles","eclesiastés"]],
    ["SNG","Cantares",["cnt","cant","cantares","cantardeloscantares"]],["ISA","Isaías",["is","isa","isaías"]],["JER","Jeremías",["jer","jeremías"]],
    ["LAM","Lamentaciones",["lm","lam","lamentaciones"]],["EZK","Ezequiel",["ez","eze","ezeq","ezequiel"]],["DAN","Daniel",["dn","dan","daniel"]],
    ["HOS","Oseas",["os","oseas"]],["JOL","Joel",["jl","joel"]],["AMO","Amós",["am","amós"]],["OBA","Abdías",["abd","abdías"]],
    ["JON","Jonás",["jon","jonás"]],["MIC","Miqueas",["mi","miq","miqueas"]],["NAM","Nahúm",["nah","nahúm"]],["HAB","Habacuc",["hab","habacuc"]],
    ["ZEP","Sofonías",["sof","sofonías"]],["HAG","Hageo",["hag","hageo"]],["ZEC","Zacarías",["zac","zacarías"]],["MAL","Malaquías",["mal","malaquías"]],
    ["MAT","Mateo",["mt","mat","mateo"]],["MRK","Marcos",["mr","mc","mar","marc","marcos"]],["LUK","Lucas",["lc","luc","lucas"]],
    ["JHN","Juan",["jn","juan"]],["ACT","Hechos",["hch","hech","hechos"]],["ROM","Romanos",["ro","rom","romanos"]],
    ["1CO","1 Corintios",["1co","1cor","1corintios"]],["2CO","2 Corintios",["2co","2cor","2corintios"]],["GAL","Gálatas",["gá","ga","gál","gal","gálatas"]],
    ["EPH","Efesios",["ef","efe","efesios"]],["PHP","Filipenses",["fil","flp","filipenses"]],["COL","Colosenses",["col","colosenses"]],
    ["1TH","1 Tesalonicenses",["1ts","1tes","1tesalonicenses"]],["2TH","2 Tesalonicenses",["2ts","2tes","2tesalonicenses"]],
    ["1TI","1 Timoteo",["1ti","1tim","1timoteo"]],["2TI","2 Timoteo",["2ti","2tim","2timoteo"]],["TIT","Tito",["tit","tito"]],
    ["PHM","Filemón",["flm","filem","filemón"]],["HEB","Hebreos",["he","heb","hebreos"]],["JAS","Santiago",["jac","stg","sant","santiago","jacobo"]],
    ["1PE","1 Pedro",["1p","1pe","1ped","1pedro"]],["2PE","2 Pedro",["2p","2pe","2ped","2pedro"]],["1JN","1 Juan",["1jn","1juan"]],
    ["2JN","2 Juan",["2jn","2juan"]],["3JN","3 Juan",["3jn","3juan"]],["JUD","Judas",["jud","judas"]],["REV","Apocalipsis",["ap","apoc","apocalipsis"]]
  ];
  const sinTildes = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const NOMBRE = {}, ALIAS = {};
  LIBROS.forEach(([id, nombre, alias]) => {
    NOMBRE[id] = nombre;
    alias.concat([nombre]).forEach(a => { ALIAS[sinTildes(a).replace(/[\s.]/g, "")] = id; });
  });

  const GUION = /[-–—‒]/;
  // libro opcional al comienzo de cada parte: "1 Co.", "Mr.", "Cantar de los Cantares"
  const RE_LIBRO = /^\s*((?:[123]|i{1,3})\s*)?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?:\s+de\s+los\s+[A-Za-zÁÉÍÓÚáéíóú]+)?)\.?\s*(.*)$/;

  function libroDesde(prefijo, palabra) {
    let p = (prefijo || "").trim().toLowerCase();
    p = { i: "1", ii: "2", iii: "3" }[p] || p;
    return ALIAS[sinTildes(p + palabra).replace(/[\s.]/g, "")] || null;
  }

  function parse(texto) {
    const refs = [], errores = [];
    let libro = null;
    String(texto || "").split(";").forEach(parte => {
      parte = parte.trim().replace(/\.$/, "");
      if (!parte) return;
      let resto = parte;
      const m = parte.match(RE_LIBRO);
      if (m && /[A-Za-zÁÉÍÓÚáéíóúñÑ]/.test(m[2])) {
        const id = libroDesde(m[1], m[2]);
        if (!id) { errores.push(parte); return; }
        libro = id; resto = m[3];
      }
      if (!libro) { errores.push(parte); return; }
      resto = resto.replace(/\s+/g, "");
      if (!resto) { errores.push(parte); return; }
      let cap = null;
      resto.split(",").forEach(trozo => {
        if (!trozo) return;
        const [a, b] = trozo.split(GUION);
        const pa = a.split(":"), pb = b != null ? b.split(":") : null;
        let c1, v1, c2, v2;
        if (pa.length === 2) { c1 = +pa[0]; v1 = +pa[1]; cap = c1; }
        else if (cap != null && trozo !== resto.split(",")[0]) { c1 = cap; v1 = +pa[0]; }   // "1:1, 4-5"
        else { c1 = +pa[0]; v1 = null; }                                                       // capítulo completo
        if (pb) {
          if (pb.length === 2) { c2 = +pb[0]; v2 = +pb[1]; }
          else if (v1 == null) { c2 = +pb[0]; v2 = null; }                                    // "1-2" capítulos
          else { c2 = c1; v2 = +pb[0]; }
        } else { c2 = c1; v2 = v1; }
        if (!c1 || isNaN(c1) || isNaN(c2) || (v1 != null && isNaN(v1)) || (v2 != null && isNaN(v2))) { errores.push(trozo); return; }
        refs.push({ b: libro, c1, v1, c2, v2 });
      });
    });
    return { refs, errores };
  }

  function formato(r) {
    const n = NOMBRE[r.b] || r.b;
    if (r.v1 == null) return r.c2 && r.c2 !== r.c1 ? `${n} ${r.c1}-${r.c2}` : `${n} ${r.c1}`;
    if (r.c2 !== r.c1) return `${n} ${r.c1}:${r.v1}-${r.c2}:${r.v2 == null ? "" : r.v2}`;
    return r.v2 !== r.v1 ? `${n} ${r.c1}:${r.v1}-${r.v2}` : `${n} ${r.c1}:${r.v1}`;
  }

  // Busca "Lectura bíblica: ..." (o "Lectura: ...") al comienzo de un párrafo
  function detectarLectura(texto) {
    const m = String(texto).match(/^\s*lectura(?:\s+b[ií]blica)?\s*:\s*(.+)$/i);
    return m ? m[1].trim() : null;
  }

  global.Refs = { parse, formato, detectarLectura, NOMBRE };
})(typeof window !== "undefined" ? window : globalThis);
