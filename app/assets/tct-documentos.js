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

async function textoDeDocx(datos) {
  const mammoth = await cargarMammoth();
  const r = await mammoth.extractRawText({ arrayBuffer: datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength) });
  return (r.value || "").replace(/\r/g, "");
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

export async function leerTextoDocumento(ext, datos) {
  switch (ext) {
    case "docx":
      return { texto: await textoDeDocx(datos), metodo: "docx/mammoth-navegador" };
    case "pdf":
      return { texto: await textoDePdf(datos), metodo: "pdf/pdfjs-navegador" };
    case "txt":
    case "md":
      return { texto: new TextDecoder("utf-8").decode(datos), metodo: "texto" };
    case "rtf":
      return { texto: rtfATexto(new TextDecoder("latin1").decode(datos)), metodo: "rtf" };
    case "doc":
      throw new Error("El formato .doc (Word antiguo) no se puede leer en el navegador. Guarda la propuesta como .docx o .pdf y vuelve a subirla.");
    default:
      throw new Error(`Formato no soportado: .${ext}`);
  }
}
