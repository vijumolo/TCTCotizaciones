/**
 * Genera una propuesta de prueba (.docx) CON una tabla de Excel incrustada
 * (objeto OLE), para probar que la app lee esa tabla sin datos de clientes.
 *
 *   bun herramientas/generar-propuesta-excel.ts
 *   -> pruebas/propuesta-gran-fondo-excel.docx
 *
 * La tabla va dentro de word/embeddings/*.xlsx, igual que cuando en Word se
 * pega una hoja de Excel: asi se reproduce el caso real sin datos personales.
 * Los datos de la propuesta son inventados (ejemplo).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/* ------------------------------- ZIP (store) ------------------------------ */

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Arma un ZIP sin comprimir (suficiente para .docx y .xlsx de prueba). */
function crearZip(entradas: { nombre: string; datos: Uint8Array }[]) {
  const trozos: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const enc = new TextEncoder();

  for (const e of entradas) {
    const nombre = enc.encode(e.nombre);
    const crc = crc32(e.datos);
    const tam = e.datos.length;
    const local = new Uint8Array(30 + nombre.length + tam);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, tam, true);
    dv.setUint32(22, tam, true);
    dv.setUint16(26, nombre.length, true);
    local.set(nombre, 30);
    local.set(e.datos, 30 + nombre.length);
    trozos.push(local);

    const cen = new Uint8Array(46 + nombre.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, tam, true);
    cv.setUint32(24, tam, true);
    cv.setUint16(28, nombre.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nombre, 46);
    central.push(cen);
    offset += local.length;
  }

  const tamCentral = central.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const fv = new DataView(fin.buffer);
  fv.setUint32(0, 0x06054b50, true);
  fv.setUint16(8, entradas.length, true);
  fv.setUint16(10, entradas.length, true);
  fv.setUint32(12, tamCentral, true);
  fv.setUint32(16, offset, true);

  const todo = new Uint8Array(offset + tamCentral + 22);
  let p = 0;
  for (const t of [...trozos, ...central, fin]) { todo.set(t, p); p += t.length; }
  return todo;
}

const u8 = (s: string) => new TextEncoder().encode(s);


/* --------------------------------- XLSX ---------------------------------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function celda(ref: string, texto: string) {
  return `<c r="${ref}" t="inlineStr"><is><t>${esc(texto)}</t></is></c>`;
}

function crearXlsx(filas: string[][]) {
  const cuerpo = filas.map((fila, i) => {
    const celdas = fila.map((v, j) => celda(`${String.fromCharCode(65 + j)}${i + 1}`, v)).join("");
    return `<row r="${i + 1}">${celdas}</row>`;
  }).join("");

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cuerpo}</sheetData></worksheet>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Hoja1" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;

  return crearZip([
    { nombre: "[Content_Types].xml", datos: u8(contentTypes) },
    { nombre: "_rels/.rels", datos: u8(rels) },
    { nombre: "xl/workbook.xml", datos: u8(workbook) },
    { nombre: "xl/_rels/workbook.xml.rels", datos: u8(wbRels) },
    { nombre: "xl/worksheets/sheet1.xml", datos: u8(sheet) },
  ]);
}


/* --------------------------------- DOCX ---------------------------------- */

const parrafo = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;

function crearDocxConExcel(parrafos: string[], xlsx: Uint8Array) {
  // PNG minimo (1x1) para el "icono" del objeto; sin el, mammoth tropieza.
  const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42m30/w8AAukB9iX4z2QAAAAASUVORK5CYII="), (ch) => ch.charCodeAt(0));
  const cuerpo = parrafos.map(parrafo).join("") +
    `<w:p><w:r><w:object w:dxaOrig="6049" w:dyaOrig="934"><v:shape id="_x0000_i1025" type="#_x0000_t75" style="width:302.25pt;height:46.5pt" o:ole=""><v:imagedata r:id="rId8" o:title=""/></v:shape><o:OLEObject Type="Embed" ProgID="Excel.Sheet.12" ShapeID="_x0000_i1025" DrawAspect="Content" ObjectID="_1" r:id="rId9"/></w:object></w:r></w:p>`;

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><w:body>${cuerpo}</w:body></w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="embeddings/Microsoft_Excel_Worksheet.xlsx"/></Relationships>`;

  return crearZip([
    { nombre: "[Content_Types].xml", datos: u8(contentTypes) },
    { nombre: "_rels/.rels", datos: u8(rels) },
    { nombre: "word/document.xml", datos: u8(document) },
    { nombre: "word/_rels/document.xml.rels", datos: u8(docRels) },
    { nombre: "word/media/image1.png", datos: png },
    { nombre: "word/embeddings/Microsoft_Excel_Worksheet.xlsx", datos: xlsx },
  ]);
}

/* --------------------------------- Datos --------------------------------- */

// Tabla de precios (los datos van SOLO dentro del Excel incrustado).
const tabla = crearXlsx([
  ["Participantes", "Hasta 800", "Hasta 1000", "Hasta 1200"],
  ["Cronometrada", "$13'900.000", "$14'500.000", "$15'100.000"],
  ["Valor Chip adicional", "11000", "9000", "8000"],
]);

const cuerpo = [
  "Tunja, 24 de noviembre de 2026",
  "Señor",
  "CAMILA TORRES RINCON",
  "Media Maraton del Caribe",
  "Barranquilla (Atlantico)",
  "Cordial saludo.",
  "Conocedores de la necesidad de contar con un cronometraje electronico para su evento de Ciclismo Ruta: MEDIA MARATON DEL CARIBE, a disputarse el 12 de Abril 2027 en Barranquilla, se envia la siguiente propuesta.",
  "COSTOS",
  "La organizacion proveera el alojamiento para 6 personas de TCT, desde dos dias antes del evento.",
  "FORMA DE PAGO",
  "El 70% como anticipo, y el restante 30% al finalizar el evento.",
  "Cualquier aclaracion, con gusto en el numero de celular +57 3000000000, y en el correo ejemplo@tctcolombia.info.",
  "Cordialmente,",
  "EQUIPO TCT",
];

const docx = crearDocxConExcel(cuerpo, tabla);

const destino = join(import.meta.dir, "..", "pruebas", "propuesta-gran-fondo-excel.docx");
mkdirSync(join(import.meta.dir, "..", "pruebas"), { recursive: true });
writeFileSync(destino, docx);
console.log("Generado:", destino, `(${docx.length} bytes)`);
