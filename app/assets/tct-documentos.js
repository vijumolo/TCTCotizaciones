/* =========================================================
   Cotizaciones TCT · lectura de documentos en el navegador
   =========================================================
   Version para el modo publicado (sitio en Vercel, sin servidor).
   Lee el archivo en el propio navegador y devuelve el texto:

     - .docx : mammoth (build de navegador), respeta parrafos y tablas.
     - .pdf  : pdfjs-dist (build de navegador) con su worker.
     - .txt / .md : texto directo.
     - .rtf  : conversion sencilla de RTF a texto.
     - .doc  : formato binario antiguo de Word; el navegador no lo puede
               leer (en el modo con servidor usaba Word del equipo). Se
               avisa al usuario y se pide .docx o .pdf.

   Replica la interfaz de server/documentos.ts:
     leerTextoDocumento(ext, datos) -> { texto, metodo }
   ========================================================= */

const RUTA_MAMMOTH = "vendor/mammoth.browser.min.js";
const RUTA_PDF = "vendor/pdf.min.mjs";
const RUTA_PDF_WORKER = "vendor/pdf.worker.min.mjs";

function baseUrl() {
  // Este modulo vive en app/assets/; la raiz del sitio (app/) es un nivel
  // arriba. El vendor (mammoth y pdfjs) cuelga de app/vendor/.
  return new URL("../", import.meta.url);
}

async function cargarMammoth() {
  if (window.mammoth) return window.mammoth;
  await new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL(RUTA_MAMMOTH, baseUrl()).href;
    s.onload = res;
    s.onerror = () => rej(new Error("No se pudo cargar el lector de Word."));
    document.head.appendChild(s);
  });
  if (!window.mammoth) throw new Error("El lector de Word no quedó disponible.");
  return window.mammoth;
}

let pdfjsPromise = null;
function cargarPdfJs() {
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = import(new URL(RUTA_PDF, baseUrl()).href).then((mod) => {
    const pdfjs = mod.default || mod;
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(RUTA_PDF_WORKER, baseUrl()).href;
    return pdfjs;
  });
  return pdfjsPromise;
}

/* ------------------------------ DOCX ------------------------------ */

/* ---------- Tablas de Excel incrustadas dentro del .docx ----------- *
 * Word permite pegar una tabla de Excel como objeto incrustado: los
 * datos NO quedan como texto del documento, sino dentro del propio .docx
 * en word/embeddings/*.xlsx. mammoth no mira ahi, asi que esa tabla se
 * perdia. Aqui se abre el .docx como ZIP, se busca el Excel de adentro y
 * se devuelve su hoja como texto separado por tabuladores, para que el
 * analizador la interprete igual que una tabla normal del documento.
 * ------------------------------------------------------------------- */

/** Lee un numero little-endian de n bytes desde la posicion o. */
function leerEntero(b, o, n) {
  let v = 0;
  for (let i = n - 1; i >= 0; i--) v = v * 256 + b[o + i];
  return v;
}

/** Descomprime un bloque del ZIP (0 = sin comprimir, 8 = deflate). */
async function desinflar(datos, metodo) {
  if (metodo === 0) return datos;
  if (metodo !== 8 || typeof DecompressionStream !== "function") return null;
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

/** Abre un ZIP (un .docx o un .xlsx) y da acceso a sus entradas. */
function abrirZip(bytes) {
  const b = bytes;
  let eocd = -1;
  const desde = Math.max(0, b.length - 66000);
  for (let i = b.length - 22; i >= desde; i--) {
    if (leerEntero(b, i, 4) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const total = leerEntero(b, eocd + 10, 2);
  const inicio = leerEntero(b, eocd + 16, 4);
  if (inicio === 0xffffffff) return null; // ZIP64: no se maneja
  const entradas = new Map();
  let off = inicio;
  for (let n = 0; n < total; n++) {
    if (leerEntero(b, off, 4) !== 0x02014b50) break;
    const metodo = leerEntero(b, off + 10, 2);
    const comprimido = leerEntero(b, off + 20, 4);
    const nl = leerEntero(b, off + 28, 2);
    const el = leerEntero(b, off + 30, 2);
    const cl = leerEntero(b, off + 32, 2);
    const local = leerEntero(b, off + 42, 4);
    const nombre = new TextDecoder("utf-8").decode(b.subarray(off + 46, off + 46 + nl));
    entradas.set(nombre, { metodo, comprimido, local });
    off += 46 + nl + el + cl;
  }
  return {
    nombres: [...entradas.keys()],
    async leer(nombre) {
      const e = entradas.get(nombre);
      if (!e) return null;
      const nl = leerEntero(b, e.local + 26, 2);
      const el = leerEntero(b, e.local + 28, 2);
      const ini = e.local + 30 + nl + el;
      return desinflar(b.subarray(ini, ini + e.comprimido), e.metodo);
    },
  };
}

/** Convierte las entidades XML basicas a texto. */
function desescaparXml(s) {
  return String(s)
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

const numeroDeHoja = (nombre) => Number((nombre.match(/sheet(\d+)\.xml/i) || [])[1] || 0);

/**
 * Convierte un libro de Excel (.xlsx) en texto: una linea por fila y las
 * celdas separadas por tabuladores (lo que necesita leerTablaPrecios).
 */
async function excelATextoTabla(bytes) {
  const zip = abrirZip(bytes);
  if (!zip) return "";
  const cadenas = [];
  const ss = await zip.leer("xl/sharedStrings.xml");
  if (ss) {
    const xml = new TextDecoder("utf-8").decode(ss);
    for (const si of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      const t = [...si[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join("");
      cadenas.push(desescaparXml(t));
    }
  }
  const hojas = zip.nombres.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n)).sort((a, b) => numeroDeHoja(a) - numeroDeHoja(b));
  const bloques = [];
  for (const nombre of hojas) {
    const bytesHoja = await zip.leer(nombre);
    if (!bytesHoja) continue;
    const xml = new TextDecoder("utf-8").decode(bytesHoja);
    const filas = [];
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const celdas = [];
      let col = 0;
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1] || "";
        const cuerpo = cm[2] || "";
        const ref = (attrs.match(/\br="([A-Z]+)\d+"/) || [])[1] || "";
        let idx = 0;
        for (const ch of ref) idx = idx * 26 + (ch.charCodeAt(0) - 64);
        idx = idx > 0 ? idx - 1 : col;
        while (col < idx) { celdas.push(""); col++; }
        const tipo = (attrs.match(/\bt="([^"]+)"/) || [])[1] || "";
        let valor = "";
        if (tipo === "inlineStr") {
          valor = [...cuerpo.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join("");
        } else {
          const v = (cuerpo.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1] ?? "";
          valor = tipo === "s" ? (cadenas[Number(v)] ?? "") : v;
        }
        celdas.push(desescaparXml(valor).trim());
        col++;
      }
      if (celdas.some((c) => c !== "")) filas.push(celdas);
    }
    if (filas.length) bloques.push(filas.map((f) => f.join("\t")).join("\n"));
  }
  return bloques.join("\n");
}

/** Saca el texto de todas las tablas de Excel incrustadas en el .docx. */
async function tablasExcelIncrustadas(datos) {
  const zip = abrirZip(datos);
  if (!zip) return "";
  const partes = [];
  for (const nombre of zip.nombres) {
    if (!/^word\/embeddings\/.*\.xlsx$/i.test(nombre)) continue;
    const bytes = await zip.leer(nombre);
    if (!bytes) continue;
    const tabla = await excelATextoTabla(bytes);
    if (tabla.trim()) partes.push(tabla);
  }
  return partes.join("\n");
}

/** Escapa texto plano para poder meterlo en HTML con seguridad. */
function escaparHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Convierte una tabla en texto (TSV) a una tabla HTML. */
function tablaTextoAHtml(texto) {
  const filas = texto.split("\n").map((l) => l.replace(/\t+$/, "")).filter((l) => l.includes("\t"));
  if (!filas.length) return "";
  const matriz = filas.map((f) => f.split("\t").map((c) => c.trim()));
  const head = matriz[0];
  const cuerpo = matriz.slice(1);
  let html = "<table><thead><tr>" + head.map((c) => "<th>" + escaparHtml(c) + "</th>").join("") + "</tr></thead><tbody>";
  for (const fila of cuerpo) {
    html += "<tr>" + fila.map((c) => "<td>" + escaparHtml(c) + "</td>").join("") + "</tr>";
  }
  return html + "</tbody></table>";
}

/** Convierte texto plano (PDF/txt) en parrafos HTML. */
function textoAHtml(texto) {
  return String(texto || "").split(/\n{2,}/).map((bloque) => {
    const t = bloque.trim();
    if (!t) return "";
    return "<p>" + escaparHtml(t).replace(/\n/g, "<br>") + "</p>";
  }).join("");
}

/**
 * Devuelve el .docx completo como HTML, con sus imagenes incluidas (en linea).
 * Es lo que permite ver la propuesta tal como se leyo, no solo los datos.
 */
async function htmlDeDocx(datos) {
  let html = "";
  try {
    const mammoth = await cargarMammoth();
    const opt = {
      convertImage: mammoth.images.imgElement(function (imagen) {
        return imagen.read("base64").then(function (b64) {
          return { src: "data:" + imagen.contentType + ";base64," + b64 };
        });
      }),
    };
    const r = await mammoth.convertToHtml({ arrayBuffer: datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength) }, opt);
    html = r.value || "";
  } catch {
    html = "";
  }
  // Metarchivos de Windows (EMF/WMF) que el navegador no muestra: se quitan
  // para no dejar imagenes rotas (la tabla incrustada se agrega abajo).
  html = html.replace(/<img[^>]*src="data:image\/(?:x-)?(?:emf|wmf)[^"]*"[^>]*>/gi, "");
  try {
    const tablas = await tablasExcelIncrustadas(datos);
    if (tablas) html += tablaTextoAHtml(tablas);
  } catch { /* sin tablas de Excel incrustadas */ }
  return html;
}

async function textoDeDocx(datos) {
  let texto = "";
  try {
    const mammoth = await cargarMammoth();
    const r = await mammoth.extractRawText({ arrayBuffer: datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength) });
    texto = (r.value || "").replace(/\r/g, "");
  } catch {
    // mammoth puede tropezar con objetos incrustados (Excel, imagenes EMF).
    // Eso no debe tumbar la importacion: abajo se intenta leer igual el Excel.
    texto = "";
  }
  try {
    const tablas = await tablasExcelIncrustadas(datos);
    if (tablas) texto = (texto ? texto + "\n\n" : "") + tablas + "\n";
  } catch { /* si algo falla aqui, se conserva lo que ya dio mammoth */ }
  if (!texto.trim()) throw new Error("No se pudo leer el texto del documento.");
  return texto;
}

/* ------------------------------- PDF ------------------------------ */

async function textoDePdf(datos) {
  const pdfjs = await cargarPdfJs();
  const doc = await pdfjs.getDocument({
    data: datos,
    useSystemFonts: false,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;

  const partes = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const contenido = await pagina.getTextContent();
    let linea = "";
    const lineas = [];
    for (const item of contenido.items) {
      if (typeof item.str !== "string") continue;
      linea += item.str;
      if (item.hasEOL) { lineas.push(linea); linea = ""; }
    }
    if (linea) lineas.push(linea);
    partes.push(lineas.join("\n"));
    pagina.cleanup?.();
  }
  doc.destroy?.();
  return partes.join("\n\n").replace(/\r/g, "");
}

/* ------------------------------ RTF ------------------------------- */

function rtfATexto(texto) {
  return texto
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => {
      const v = Number(n);
      return String.fromCharCode(v < 0 ? v + 65536 : v);
    })
    .replace(/\\par[d]?\b/g, "\n")
    .replace(/\\line\b/g, "\n")
    .replace(/\\tab\b/g, "\t")
    .replace(/\\cell\b/g, "\t")
    .replace(/\\row\b/g, "\n")
    .replace(/\{\\\*[^{}]*\}/g, "")
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, "")
    .replace(/[{}]/g, "");
}

/* --------------------------- Dispatcher --------------------------- */

/**
 * Lee un documento y devuelve su texto plano y, cuando se puede, su HTML
 * completo con imagenes (para ver la propuesta tal como se leyo).
 */
export async function leerDocumento(ext, datos) {
  if (ext === "docx") {
    const texto = await textoDeDocx(datos);
    let html = "";
    try { html = await htmlDeDocx(datos); } catch { /* sin HTML */ }
    return { texto, html, metodo: "docx/mammoth-navegador" };
  }
  if (ext === "pdf") {
    const texto = await textoDePdf(datos);
    return { texto, html: textoAHtml(texto), metodo: "pdf/pdfjs-navegador" };
  }
  if (ext === "txt" || ext === "md") {
    const texto = new TextDecoder("utf-8").decode(datos);
    return { texto, html: textoAHtml(texto), metodo: "texto" };
  }
  if (ext === "rtf") {
    const texto = rtfATexto(new TextDecoder("latin1").decode(datos));
    return { texto, html: textoAHtml(texto), metodo: "rtf" };
  }
  if (ext === "doc") {
    throw new Error("El formato .doc (Word antiguo) no se puede leer en el navegador. Guarda la propuesta como .docx o .pdf y vuelve a subirla.");
  }
  throw new Error(`Formato no soportado: .${ext}`);
}

export async function leerTextoDocumento(ext, datos) {
  const r = await leerDocumento(ext, datos);
  return { texto: r.texto, metodo: r.metodo };
}
