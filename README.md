# Mi Diario

App web personal, pensada para el celular, para organizar distintas áreas de mi vida: finanzas, universidad, estudio de la Biblia, apuntes y calendario.

## Estado actual
- Página principal con saludo según la hora (Buenos días / tardes / noches) y versículo del día (Reina-Valera 1909).
- Cumpleaños del día (de Google Calendar) en una píldora menta bajo el saludo; solo aparece si alguien está de cumpleaños.
- **Libros:** biblioteca con tus PDF y EPUB de *Mi Diario/Libros* (cada subcarpeta es un estante), separada en Leyendo, Por leer y Leídos (cambian solos). Portadas propias o automáticas. Cada libro se descarga al celular para leerlo sin internet y se puede quitar para ahorrar espacio. Lector de PDF (zoom, ir a página, índice) y de EPUB (tamaño de letra, índice) que recuerda dónde ibas, también entre aparatos.
- **Subrayados:** al leer, seleccionas un texto y eliges uno de los 5 colores de la Biblia; puedes agregarle un comentario o enviarlo a un apunte como cita del libro. Todos quedan en una sola lista con filtros, y al tocar uno se abre el libro en ese lugar.
- **Libro arriba del apunte:** en «Más opciones» de un apunte eliges un libro (o un video, uno de los dos) y queda arriba en pantalla dividida. El botón 🔖 inserta la página donde vas («p. 45» o «Cap. 3 · 40%»), y al tocar la marca el libro salta ahí. Desde el lector se ven los apuntes de ese libro.
- **Universidad (beta):** inicio con la semana, próximas evaluaciones, clases del día, promedio global y avance de la malla; malla de Ingeniería Civil Biomédica UV con requisitos que se desbloquean; notas por ramo con porcentajes editables, cuánto te falta para eximirte (4,0) o para aprobar el examen; promedio por semestre y global; horario. Las evaluaciones del Calendario llegan solas a las notas de su ramo.
- Seis accesos directos (2 × 3): Finanzas, Universidad, Biblia, Apuntes, Libros y Calendario.
- **Calendario:** vista Mes (puntitos por evento) y Semana (barras por hora, con el horario de clases encima si se quiere); crear, editar y borrar eventos de Google Calendar; marcar un evento como Prueba o Entrega de un ramo y, cuando la prueba ya pasó, agregar la nota. Pestaña Horario con los ramos (profesor, sala y color) y las fechas del semestre. Los eventos que se repiten solo se ven (se cambian en Google Calendar).
- Barra lateral colapsable con los accesos.
- Inicio de sesión una sola vez por dispositivo (nombre + PIN guardados en el navegador).
- **Biblia:** lector de la Reina-Valera 1909 con lectura en cascada, selector libro → capítulo → versículo, buscador de frases (3 palabras o más), tamaño de letra y modo claro/oscuro. El texto se descarga una vez (unos 2 MB) desde el repositorio open-bibles y queda guardado en el dispositivo.
- **Destacados:** tocar un versículo permite destacarlo con 4 colores de la paleta (con nombres editables); tocando otro versículo con la hoja abierta se selecciona un tramo de versículos seguidos, agregar un comentario corto (globito) y copiarlo. La lista "Mis destacados" los muestra filtrados por color o comentario. Por ahora se guardan en el dispositivo.
- **Finanzas:** saldo del banco, la alcancía y la beca de alimentación; gastos, ingresos y transferencias; tarjeta «Por pagar» con el diezmo (10 %) y el ahorro (20 % de lo que queda) pendientes y acumulados entre meses, y cuentas por pagar con fecha, abonos y casilla de pagado; gastos e ingresos fijos que se anotan solos cada mes, tope por categoría, metas de ahorro y «Ajustar saldo». Se guarda en las hojas "Finanzas" y "Finanzas ajustes".

## Archivos
| Archivo | Qué contiene |
|---|---|
| `index.html` | Estructura de la página |
| `styles.css` | Colores y diseño |
| `app.js` | Saludo, versículo, menú y sesión |
| `biblia.html` / `biblia.css` / `biblia.js` | Lector de la Biblia |
| `versiculos.js` | Lista de versículos (se pueden agregar más) |
| `config.js` | Dirección del script de Google (no es secreta) |
| `nube.js` | Conexión con el script de Google |
| `apps-script/Codigo.gs` | Código para pegar en Apps Script |
| `planes.html` / `planes.css` / `planes.js` | Planes de estudio en el celular |
| `editor.html` / `editor.css` / `editor.js` | Editor de planes (escritorio) |
| `planes-comun.js` | División del Doc en mensajes y días |
| `apuntes.html` / `apuntes.css` / `apuntes.js` | Apuntes: carpetas, series y editor |
| `calendario.html` / `calendario.css` / `calendario.js` | Calendario, horario, ramos y notas de pruebas |
| `libros.html` / `libros.css` / `libros.js` | Biblioteca de libros |
| `lector.html` / `lector.css` / `lector.js` | Lector de PDF (PDF.js) y EPUB |
| `universidad.html` / `universidad.css` / `universidad.js` | Universidad: inicio, malla, notas y horario |
| `uni-comun.js` | Malla, registros de notas y cálculos (también lo usa el Calendario) |
| `libros-comun.js` | Descargas, portadas, estados, subrayados y lectura de EPUB |
| `lector-sb.js` | Subrayar, comentar y enviar a un apunte desde el lector |
| `subrayados.html` / `subrayados.js` | Lista de todos los subrayados |
| `tema.js` | Modo claro, oscuro o según el sistema |
| `frases.js` | Frases destacadas de los estudios |
| `PENDIENTES.md` | Lista de pendientes e ideas |
| `refs.js` | Lectura de citas bíblicas en español (Mr. 1:1-8; Is. 40:3) |
| `manifest.json` + `icons/` | Para instalarla en la pantalla de inicio del celular |

## Paleta
`#fff0f3` fondo · `#ffd3dd` versículo · `#92a1c3` Finanzas · `#bed1e3` Universidad · `#f3a0ad` Biblia · `#cca1c9` Apuntes · `#bfdccf` Calendario (menta suave)

Fuentes: Great Vibes (saludo), Quicksand (texto) y Georgia (texto bíblico).

## Conexión con Google
Todo pasa por un solo proyecto de Apps Script (`apps-script/Codigo.gs`), implementado como aplicación web.
- `configurar()` crea en Drive la carpeta **Mi Diario**, la hoja **Mi Diario – datos** y una clave secreta.
- La app pide esa clave una vez por dispositivo y la usa en cada pedido.
- Respalda los destacados y comentarios de la Biblia (pestaña *Destacados*).
- Lee Google Docs con estilos de título (Título 1 = mensaje, Título 2 = título, Título 3 = subtítulo) para armar planes.
- Los planes se crean como borrador; aparecen en el celular solo al publicarlos (antes se muestra el orden completo para confirmarlo).
- Guarda los planes como archivos en *Mi Diario/Planes* (privados en Drive; el contenido de los estudios no pasa por este repositorio) y el avance en la pestaña *Progreso*.
- Guarda los apuntes en *Mi Diario/Apuntes*: cada carpeta elige un Doc con pestañas (una por apunte) o un Doc por apunte con su título arriba. Las pestañas usan el servicio avanzado **Google Docs API** del script y trae a la app lo que se edite en Docs (títulos, listas, negrita, cursiva, 6 colores de letra y 3 tamaños).
- Lee y escribe en Google Calendar. Las pruebas y entregas guardan etiquetas privadas en el evento (tipo, ramo y nota). Los ramos y el horario van en las pestañas *Ramos* y *Horario*, y las fechas del semestre en *Ajustes*.
- Lista los libros de *Mi Diario/Libros*, los entrega por partes a la app y guarda su estado en la pestaña *Libros*. Las portadas van en *Mi Diario/Portadas de libros*.
- Guarda los subrayados en la pestaña *Subrayados* y puede agregar una cita de libro al final de un apunte.
- Guarda las notas de cada ramo en la pestaña *Universidad* (y el ramo de la malla de cada ramo del horario en *Ramos*).
- Respalda las frases destacadas de los estudios en la pestaña *Frases*, las destaca en el Doc de origen y publica sus comentarios en el panel de comentarios del Doc (con la frase citada).
