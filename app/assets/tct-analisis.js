// server/analisis.ts
var MESES = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
  ene: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dic: 12
};
function normalizar(s) {
  return s.replace(/[\u00a0\u2007\u202f]/g, " ").replace(/[ \t]+/g, " ").replace(/\n{2,}/g, `
`).trim();
}
function normalizarConservandoTabs(s) {
  return s.replace(/[\u00a0\u2007\u202f]/g, " ").replace(/ {2,}/g, " ").replace(/\n{2,}/g, `
`).trim();
}
function norm(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}
function pares(lineas) {
  const mapa = new Map;
  for (const linea of lineas) {
    const l = linea.trim();
    if (!l)
      continue;
    const m1 = l.match(/^([^:]{2,50})\s*:\s*(.+)$/);
    if (m1) {
      const k = norm(m1[1]);
      const v = m1[2].trim();
      if (v && !mapa.has(k))
        mapa.set(k, v);
      continue;
    }
    const m2 = l.match(/^([^:]{2,50}?)\s*[.\u2026]{2,}\s*(.+)$/);
    if (m2) {
      const k = norm(m2[1]);
      const v = m2[2].trim();
      if (v && !mapa.has(k))
        mapa.set(k, v);
      continue;
    }
    const celdas = l.split(/\t+|\s\|\s|\|/).map((c) => c.trim()).filter(Boolean);
    if (celdas.length >= 2) {
      for (let i = 0;i < celdas.length - 1; i++) {
        const k = norm(celdas[i]);
        const v = celdas[i + 1].trim();
        if (k && v && k.length <= 50 && !mapa.has(k))
          mapa.set(k, v);
      }
    }
  }
  return mapa;
}
function buscar(mapa, claves) {
  const nc = claves.map(norm);
  for (const [k, v] of mapa) {
    const nk = norm(k);
    for (const c of nc)
      if (c && nk === c)
        return { valor: v, clave: k };
  }
  for (const [k, v] of mapa) {
    const nk = norm(k);
    for (const c of nc)
      if (c && (nk.includes(c) || c.includes(nk)))
        return { valor: v, clave: k };
  }
  return null;
}
function buscarMonto(mapa, claves) {
  const r = buscar(mapa, claves);
  if (!r)
    return null;
  const n = parseMonto(r.valor);
  return n === null ? null : { valor: n, clave: r.clave };
}
function parseMonto(texto) {
  if (!texto)
    return null;
  let t = texto.toLowerCase().replace(/\s/g, "").replace(/cop\b/, "");
  // Apostrofos que Word/tipografia usan como separador de miles: ' ’ ‘ ′.
  t = t.replace(/[\u2018\u2019\u02bc\u2032]/g, "'").replace(/(\d)'(\d)/g, "$1$2");
  const sufijos = [
    [/(\d(?:[\d.,]*\d)?)m$/, 1e6],
    [/(\d(?:[\d.,]*\d)?)k$/, 1000]
  ];
  for (const [re, mul] of sufijos) {
    const m = t.match(re);
    if (m) {
      const n = parseDecimal(m[1]);
      if (n !== null)
        return n * mul;
    }
  }
  const m = t.match(/-?\d[\d.,]*/);
  if (!m)
    return null;
  return parseDecimal(m[0]);
}
function parseDecimal(s) {
  let t = s.replace(/[^\d.,-]/g, "");
  // Quita separadores que quedan al final (por ejemplo el punto de la frase:
  // "5'200.000." -> "5'200.000"), que antes rompian el numero.
  t = t.replace(/[.,]+$/, "");
  if (!t)
    return null;
  const neg = t.startsWith("-");
  t = t.replace(/-/g, "");
  const puntos = (t.match(/\./g) ?? []).length;
  const commas = (t.match(/,/g) ?? []).length;
  if (puntos > 0 && commas > 0) {
    if (t.lastIndexOf(",") > t.lastIndexOf("."))
      t = t.replace(/\./g, "").replace(",", ".");
    else
      t = t.replace(/,/g, "");
  } else if (puntos > 0) {
    const ultimo = t.lastIndexOf(".");
    const decimales = t.length - ultimo - 1;
    const esMiles = /^\d{1,3}(\.\d{3})+$/.test(t);
    if (esMiles || puntos > 1 && decimales === 3)
      t = t.replace(/\./g, "");
    else if (decimales === 3 && puntos === 1)
      t = t.replace(/\./g, "");
  } else if (commas > 0) {
    const ultimo = t.lastIndexOf(",");
    const decimales = t.length - ultimo - 1;
    const esMiles = /^\d{1,3}(,\d{3})+$/.test(t);
    if (esMiles)
      t = t.replace(/,/g, "");
    else
      t = t.replace(",", ".");
  }
  const n = Number(t);
  if (!Number.isFinite(n))
    return null;
  return neg ? -n : n;
}
function parseFecha(texto) {
  if (!texto)
    return;
  const t = texto.toLowerCase().replace(/[\u00a0]/g, " ").replace(/(\d)(\d{4})\b/g, "$1 de $2");
  let m = t.match(/(\d{1,2})\s*(?:de\s*)?([a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+)\s*(?:de\s*)?(\d{4})/);
  if (m && MESES[m[2]] !== undefined)
    return iso(Number(m[3]), MESES[m[2]], Number(m[1]));
  m = t.match(/([a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+)\s+(\d{1,2})\s*(?:de\s*)?(\d{4})/);
  if (m && MESES[m[1]] !== undefined)
    return iso(Number(m[3]), MESES[m[1]], Number(m[2]));
  m = t.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m)
    return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (m) {
    let anio = Number(m[3]);
    if (anio < 100)
      anio += 2000;
    return iso(anio, Number(m[2]), Number(m[1]));
  }
  return;
}
function iso(anio, mes, dia) {
  if (!anio || !mes || !dia)
    return;
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31)
    return;
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}
function detectarDeporte(texto) {
  const t = norm(texto);
  const reglas = [
    ["Trail Running", /\btrail\s*(running|run)?\b/],
    ["MTB", /\bmtb\b|\bmountain\s*bike\b|\bbike\b/],
    ["C.R.I.", /\bc\s?\.?\s?r\s?\.?\s?i\s?\.?\b/],
    ["Road Race", /\broad\s*(race|running)?\b|\bcircuit\b/],
    ["Atletismo", /\batletismo\b|\btrack\b/],
    ["Triatlon", /\btriatlon\b/],
    ["Duathlon", /\bduatlon\b/],
    ["Canicross", /\bcanicross\b/],
    ["Ultra", /\bultra\b/],
    ["Senderismo", /\bsenderismo\b|\btrekking\b|\bhiking\b/],
    ["Ciclismo", /\bciclismo\b|\bciclistico\b/],
    ["Running", /\brunning\b|\bcarrera\b/]
  ];
  for (const [nombre, re] of reglas) {
    const m = t.match(re);
    if (m)
      return { valor: nombre, fuente: m[0].trim() };
  }
  return null;
}
function detectarChip(texto) {
  const t = norm(texto);
  const reglas = [
    ["No Retornable", /\bno\s+retornable\b|\bno\s+retornables\b|\bno\s+retornable(s)?\b/],
    ["Retornable", /\bretornable\b|\bretornables\b/]
  ];
  for (const [nombre, re] of reglas) {
    const m = t.match(re);
    if (m)
      return { valor: nombre, fuente: m[0].trim() };
  }
  const sinRetorno = t.match(/\b(?:sin\s+retorno|no\s+se\s+devuelve|no\s+devuelve|no\s+devolucion)\b/);
  if (sinRetorno)
    return { valor: "No Retornable", fuente: sinRetorno[0].trim() };
  const conRetorno = t.match(/\b(?:con\s+retorno|se\s+devuelve|devuelve\s+el\s+chip|devolucion\s+del\s+chip)\b/);
  if (conRetorno)
    return { valor: "Retornable", fuente: conRetorno[0].trim() };
  if (/\bchips?\b/.test(t))
    return { valor: "Por definir", fuente: "chip" };
  return null;
}
function detectarAlojamiento(mapa, texto) {
  const r = buscar(mapa, [
    "alojamiento",
    "hospedaje",
    "hotel",
    "incluye alojamiento",
    "alojamiento incluido",
    "residencia",
    "alimentacion",
    "habitacion"
  ]);
  if (r) {
    const v = norm(r.valor);
    if (/^(si|sí|incluido|incluida|incluye|todo incluido)/.test(v))
      return { valor: "Si", fuente: r.clave };
    if (/^(no|negativo|no incluye|no incluido)/.test(v))
      return { valor: "No", fuente: r.clave };
    if (/por definir|a definir|a confirmar/.test(v))
      return { valor: "Por definir", fuente: r.clave };
  }
  const t = norm(texto);
  const m = t.match(/(alojamiento|hospedaje|hotel|residencia|habitacion)\s*(?:incluido|incluida|:)?\s*(si|no|por definir|a definir)/);
  if (m) {
    if (m[2] === "si")
      return { valor: "Si", fuente: m[0] };
    if (m[2] === "no")
      return { valor: "No", fuente: m[0] };
    return { valor: "Por definir", fuente: m[0] };
  }
  return null;
}
function detectarDestinatario(lineas) {
  for (let i = 0;i < lineas.length; i++) {
    const l = lineas[i].trim();
    if (!/^(se[ñn]or(?:a|ita)?|sr\.?|sra\.?|d[ñn]a\.?)\b/i.test(l))
      continue;
    for (let j = i + 1;j <= Math.min(i + 4, lineas.length - 1); j++) {
      const cand = lineas[j].trim();
      if (!cand)
        continue;
      if (cand.length > 60)
        break;
      if (/^(cordial|saludo|atentamente|estimado|querido)\b/i.test(cand))
        break;
      if (esNombreEnMayusculas(cand)) {
        return { valor: cand.replace(/\s+/g, " "), linea: j };
      }
    }
  }
  return null;
}
function esNombreEnMayusculas(linea) {
  const palabras = linea.split(/\s+/);
  if (palabras.length < 2 || palabras.length > 5)
    return false;
  for (const p of palabras) {
    const limpio = p.replace(/\.$/, "");
    if (limpio.length < 2)
      return false;
    if (!/^\p{Lu}/u.test(limpio))
      return false;
    if (!/^[\p{L}.'-]+$/u.test(limpio))
      return false;
  }
  const letras = linea.replace(/[^\p{L}]/gu, "");
  if (!letras.length)
    return false;
  const mayus = (letras.match(/\p{Lu}/gu) ?? []).length;
  return mayus / letras.length >= 0.8;
}
function detectarEvento(texto) {
  const patrones = [
    /evento\s+(?:de\s+[^:,]{0,40})?:?\s*([A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1'&-]*(?:\s+[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1'&-]*){0,6})\s*,\s*a\s+(?:disputarse|celebrarse)/i,
    /evento\s+de\s+[^:]{0,40}:\s*([A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1'&-]*(?:\s+[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1'&-]*){0,6})/,
    /evento\s+de\s+[^,]{0,40},\s*([A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1'&-]*(?:\s+[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1'&-]*){0,6})\s*,/
  ];
  for (const re of patrones) {
    const m = texto.match(re);
    if (m) {
      const valor = m[1].replace(/\s+/g, " ").trim().replace(/[,.]$/, "");
      if (valor.length >= 3 && valor.length <= 80 && valor.split(/\s+/).length <= 8) {
        return { valor, fuente: m[0].trim().slice(0, 80) };
      }
    }
  }
  return null;
}
function detectarOrganizacionYCiudad(lineas) {
  const dest = detectarDestinatario(lineas);
  if (!dest)
    return {};
  const out = {};
  for (let j = dest.linea + 1;j <= Math.min(dest.linea + 4, lineas.length - 1); j++) {
    const cand = lineas[j].trim();
    if (!cand)
      continue;
    if (/^(cordial|saludo|atentamente|estimado|querido|timers\s+colombia|tct\s+colombia|senor|senora)\b/i.test(cand))
      break;
    if (cand.length > 60)
      break;
    const palabras = cand.split(/\s+/).length;
    const conDepartamento = /\([A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20}\)/.test(cand);
    const conComa = cand.includes(",");
    const esUnaPalabra = palabras === 1;
    const conGentilicio = /^(.+?)\s+(D\.?C\.?|D\.?E\.?)$/i.test(cand);
    if (!out.ciudad && (conDepartamento || conComa || esUnaPalabra || conGentilicio) && !/^(TCT|Timers)/i.test(cand)) {
      // La sede suele venir como "Ciudad (Departamento)": se deja solo la ciudad.
      out.ciudad = cand.replace(/\s*\([^)]*\)\s*$/, "").trim() || cand;
      continue;
    }
    if (!out.organizacion)
      out.organizacion = cand;
  }
  return out;
}
function detectarFechasEvento(texto) {
  const t = texto.replace(/\s+/g, " ");
  const rango = t.match(/d[ií]as?\s+(\d{1,2})\s+al\s+(\d{1,2})\s+de\s+([a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+)\s+(?:de\s+)?(\d{4})/i);
  if (rango) {
    const mes = MESES[norm(rango[3])];
    if (mes) {
      const anio = Number(rango[4]);
      return {
        inicio: iso(anio, mes, Number(rango[1])),
        fin: iso(anio, mes, Number(rango[2])),
        fuente: rango[0].trim()
      };
    }
  }
  const rango2 = t.match(/del?\s+(\d{1,2})\s+al\s+(\d{1,2})\s+de\s+([a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+)\s+(?:de\s+)?(\d{4})/i);
  if (rango2) {
    const mes = MESES[norm(rango2[3])];
    if (mes) {
      const anio = Number(rango2[4]);
      return {
        inicio: iso(anio, mes, Number(rango2[1])),
        fin: iso(anio, mes, Number(rango2[2])),
        fuente: rango2[0].trim()
      };
    }
  }
  const unica = t.match(/a\s+disputarse[^.]*?(\d{1,2}\s+(?:de\s+)?[a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+\s+(?:de\s+)?\d{4})/i);
  if (unica) {
    const d = parseFecha(unica[1]);
    if (d)
      return { inicio: d, fin: d, fuente: unica[1].trim() };
  }
  const unica2 = t.match(/a\s+(?:disputarse|celebrarse|realizarse)[^.]*?(\d{4})/i);
  if (unica2) {
    const soloAnio = Number(unica2[1]);
    const mes = (t.match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/i) ?? [])[0];
    const dia = (t.match(/(\d{1,2})\s+(?:de\s+)?[a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+\s+(?:de\s+)?\d{4}/i) ?? [])[1];
    const mesN = mes ? MESES[norm(mes)] : undefined;
    if (mesN && dia) {
      const d = iso(soloAnio, mesN, Number(dia));
      if (d)
        return { inicio: d, fin: d, fuente: `${dia} ${mes} ${soloAnio}` };
    }
  }
  return {};
}
function detectarPorcentajeAnticipo(texto) {
  const t = texto.toLowerCase().replace(/\s+/g, " ");
  const m = t.match(/(\d{1,3})\s*%\s*(?:como\s*)?anticipo/);
  if (m) {
    const p = Number(m[1]);
    if (p > 0 && p <= 100)
      return p;
  }
  const m2 = t.match(/anticipo\s*(?:del|de)?\s*(\d{1,3})\s*%/);
  if (m2) {
    const p = Number(m2[1]);
    if (p > 0 && p <= 100)
      return p;
  }
  const m3 = t.match(/(\d{1,3})\s*%\s*(?:de\s*)?anticipo/);
  if (m3) {
    const p = Number(m3[1]);
    if (p > 0 && p <= 100)
      return p;
  }
  return null;
}
function leerTablaPrecios(lineas) {
  const cabecera = lineas.find((l) => /participantes/i.test(l) && l.includes("\t"));
  if (!cabecera)
    return;
  const cols = cabecera.split("\t").map((c) => c.trim());
  const indice = cols.findIndex((c) => /participantes/i.test(c));
  if (indice < 0)
    return;
  const filas = [];
  const filasRaw = [];
  let enTabla = true;
  for (const l of lineas) {
    if (l === cabecera)
      continue;
    if (!l.includes("\t")) {
      if (filasRaw.length)
        enTabla = false;
      continue;
    }
    if (!enTabla)
      continue;
    filasRaw.push(l.split("\t").map((c) => c.trim()));
  }
  for (const fila of filasRaw) {
    const etiqueta = fila[indice];
    if (!etiqueta)
      continue;
    // Cada columna de precio da una entrada, para no perder los rangos de
    // participantes (por ejemplo "Hasta 800", "Hasta 1000").
    for (let j = 0;j < fila.length; j++) {
      if (j === indice)
        continue;
      const monto = parseMonto(fila[j]);
      if (monto !== null && monto >= 1000) {
        filas.push({ participantes: etiqueta, columna: cols[j] || "", costo: monto });
      }
    }
  }
  return filas.length ? filas : undefined;
}
function detectarParticipantes(texto) {
  const m = texto.match(/(\d{2,5})\s*(?:participantes|deportistas|inscritos|atletas)\b/i);
  if (m) {
    const n = Number(m[1]);
    if (n > 0)
      return n;
  }
  return;
}
/**
 * Costo escrito en una frase (no como "costo: valor"): por ejemplo
 * "el costo neto del servicio ... es de $ 5'200.000". Se elige el monto
 * mas parecido al total del servicio y se descartan los precios por unidad
 * (chip adicional, por participante, por punto), que no son el costo total.
 */
function detectarCostoEnTexto(texto) {
  const t = texto.replace(/\s+/g, " ");
  const candidatos = [];
  for (const m of t.matchAll(/\b(costo|valor|precio)\b[^.]{0,140}?\$\s*([\d][\d.,'\u2018\u2019\u02bc\u2032]*)/gi)) {
    const frag = m[0];
    const monto = parseMonto(m[2]);
    if (monto === null || monto <= 0)
      continue;
    let peso = 0;
    if (/costo\s+(neto\s+)?(del\s+)?servicio/i.test(frag))
      peso += 3;
    if (/\bneto\b/i.test(frag))
      peso += 1;
    if (/\btotal\b/i.test(frag))
      peso += 2;
    if (/\bpara\s+[\d.,]+\s+participantes/i.test(frag))
      peso += 1;
    if (/\b(adicional|cada\s+uno|por\s+punto|por\s+participante|unidad)\b/i.test(frag))
      peso -= 2;
    candidatos.push({ monto, peso });
  }
  if (!candidatos.length)
    return null;
  candidatos.sort((a, b) => b.peso - a.peso || b.monto - a.monto);
  return candidatos[0].monto;
}
function analizarPropuesta(texto, metodo = "") {
  const limpio = normalizar(texto);
  const conTabs = normalizarConservandoTabs(texto);
  const lineas = limpio.split(`
`);
  const lineasConTabs = conTabs.split(`
`);
  const mapa = pares(lineas);
  const fuente = {};
  const salida = { campos_fuente: fuente, texto: limpio, metodo };
  const c = buscar(mapa, [
    "nombre del contacto",
    "contacto",
    "nombre",
    "cliente",
    "solicitante",
    "organizador",
    "razon social",
    "destinatario",
    "para",
    "atentamente senor"
  ]);
  if (c) {
    salida.contacto = limpiarNombre(c.valor);
    fuente.contacto = c.clave;
  }
  const e = buscar(mapa, [
    "nombre del evento",
    "evento",
    "evento o proyecto",
    "nombre de evento",
    "actividad",
    "proyecto",
    "nombre de la actividad",
    "competicion",
    "carrera"
  ]);
  if (e) {
    salida.evento = limpiarNombre(e.valor);
    fuente.evento = e.clave;
  }
  const ci = buscar(mapa, [
    "ciudad del evento",
    "ciudad",
    "sede",
    "lugar",
    "localidad",
    "municipio",
    "ciudad sede"
  ]);
  if (ci) {
    salida.ciudad = limpiarNombre(ci.valor);
    fuente.ciudad = ci.clave;
  }
  const tel = buscar(mapa, [
    "numero de contacto",
    "telefono",
    "numero",
    "contacto telefonico",
    "celular",
    "movil",
    "tel",
    "whatsapp"
  ]);
  if (tel) {
    salida.telefono = limpiarTelefono(tel.valor);
    fuente.telefono = tel.clave;
  }
  const fi = buscar(mapa, [
    "fecha de inicio",
    "fecha inicio",
    "inicio del evento",
    "inicio",
    "fechas del evento",
    "fechas",
    "fecha",
    "desde",
    "fecha del evento",
    "fecha inicial"
  ]);
  if (fi) {
    const d = parseFecha(fi.valor);
    if (d) {
      salida.fecha_inicio = d;
      fuente.fecha_inicio = fi.clave;
    }
  }
  const ff = buscar(mapa, [
    "fecha de fin",
    "fecha fin",
    "fin del evento",
    "fin",
    "hasta",
    "fecha final",
    "fecha termino",
    "fecha de terminacion"
  ]);
  if (ff) {
    const d = parseFecha(ff.valor);
    if (d) {
      salida.fecha_fin = d;
      fuente.fecha_fin = ff.clave;
    }
  }
  if (!salida.fecha_inicio || !salida.fecha_fin) {
    const r = rangoDeFechas(limpio);
    if (r.inicio && !salida.fecha_inicio) {
      salida.fecha_inicio = r.inicio;
      fuente.fecha_inicio = "rango de fechas";
    }
    if (r.fin && !salida.fecha_fin) {
      salida.fecha_fin = r.fin;
      fuente.fecha_fin = "rango de fechas";
    }
  }
  const costo = buscarMonto(mapa, [
    "costo total",
    "costo del servicio",
    "costo",
    "valor total",
    "total",
    "precio",
    "valor",
    "presupuesto",
    "inversion",
    "total cotizacion",
    "cotizacion"
  ]);
  if (costo) {
    salida.costo = costo.valor;
    fuente.costo = costo.clave;
  }
  if (salida.costo === undefined) {
    const cTexto = detectarCostoEnTexto(limpio);
    if (cTexto !== null) {
      salida.costo = cTexto;
      fuente.costo = "costo en el texto (frase)";
    }
  }
  const ant = buscarMonto(mapa, [
    "valor del anticipo",
    "anticipo",
    "abono inicial",
    "abono",
    "senado",
    "senia",
    "cuota inicial",
    "pago inicial",
    "anticipo a pagar"
  ]);
  if (ant) {
    salida.anticipo = ant.valor;
    fuente.anticipo = ant.clave;
  }
  const alo = detectarAlojamiento(mapa, limpio);
  if (alo) {
    salida.alojamiento = alo.valor;
    fuente.alojamiento = alo.fuente;
  }
  const dep = buscar(mapa, [
    "tipo de deporte",
    "deporte a cronometrar",
    "deporte",
    "disciplina",
    "especialidad",
    "modalidad"
  ]);
  if (dep) {
    const d = detectarDeporte(dep.valor);
    if (d) {
      salida.deporte = d.valor;
      fuente.deporte = dep.clave;
    }
  }
  if (!salida.deporte) {
    const d = detectarDeporte(limpio);
    if (d) {
      salida.deporte = d.valor;
      fuente.deporte = `texto (${d.fuente})`;
    }
  }
  const ch = buscar(mapa, [
    "tipo de chip",
    "chip a utilizar",
    "chip",
    "chips",
    "tecnologia de chip",
    "sistema de cronometraje",
    "cronometraje",
    "sistema de chip"
  ]);
  if (ch) {
    const c2 = detectarChip(ch.valor);
    if (c2) {
      salida.chip = c2.valor;
      fuente.chip = ch.clave;
    }
  }
  if (!salida.chip) {
    const c2 = detectarChip(limpio);
    if (c2) {
      salida.chip = c2.valor;
      fuente.chip = `texto (${c2.fuente})`;
    }
  }
  if (!salida.contacto) {
    const dest = detectarDestinatario(lineas);
    if (dest) {
      salida.contacto = dest.valor;
      fuente.contacto = "destinatario de la carta";
    }
  }
  if (!salida.evento) {
    const ev = detectarEvento(limpio);
    if (ev) {
      salida.evento = ev.valor;
      fuente.evento = `texto (${ev.fuente})`;
    }
  }
  if (!salida.fecha_inicio || !salida.fecha_fin) {
    const fe = detectarFechasEvento(limpio);
    if (fe.inicio && !salida.fecha_inicio) {
      salida.fecha_inicio = fe.inicio;
      fuente.fecha_inicio = fe.fuente ?? "texto";
    }
    if (fe.fin && !salida.fecha_fin) {
      salida.fecha_fin = fe.fin;
      fuente.fecha_fin = fe.fuente ?? "texto";
    }
  }
  if (!salida.ciudad) {
    const org = detectarOrganizacionYCiudad(lineas);
    if (org.ciudad) {
      salida.ciudad = org.ciudad;
      fuente.ciudad = "ciudad en la carta";
    }
  }
  if (!salida.ciudad) {
    const m = limpio.match(/evento\s+(?:que\s+)?(?:se\s+)?(?:realiza|disputa|celebra)[^,.]*?,\s*([^,.\n]{3,60})/i);
    if (m) {
      salida.ciudad = limpiarNombre(m[1]);
      fuente.ciudad = "texto (ciudad del evento)";
    }
  }
  if (!salida.ciudad) {
    const m = limpio.match(/^\s*([A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][\w\u00c1\u00e9\u00ed\u00f3\u00fa\u00f1 .'-]{2,40}),\s*\d{1,2}\s/m);
    if (m) {
      salida.ciudad = m[1].trim();
      fuente.ciudad = "ciudad de la carta (origen de TCT)";
    }
  }
  if (!salida.telefono) {
    const m = limpio.match(/n[uú]mero\s+de\s+contacto\s*[:\-]?\s*(\+?[\d\s().-]{7,20})/i);
    if (m) {
      salida.telefono = limpiarTelefono(m[1]);
      fuente.telefono = "numero de contacto en el texto";
    }
  }
  const tabla = leerTablaPrecios(lineasConTabs);
  if (tabla) {
    salida.tabla_precios = tabla;
    const cabecera = lineasConTabs.find((l) => /participantes/i.test(l) && l.includes("\t"));
    const filaCrono = lineasConTabs.find((l) => /cronometra/i.test(l) && l.includes("\t"));
    if (cabecera && filaCrono) {
      const cols = cabecera.split("\t").map((c) => c.trim());
      const iPart = cols.findIndex((c) => /participantes/i.test(c));
      const celdas = filaCrono.split("\t").map((c) => c.trim());
      const monto = parseMonto(celdas[iPart + 1] ?? "");
      if (monto !== null) {
        salida.costo = monto;
        fuente.costo = "tabla de precios de la propuesta";
      }
    }
  }
  if (salida.participantes === undefined) {
    const p = detectarParticipantes(limpio);
    if (p)
      salida.participantes = p;
  }
  if (salida.anticipo === undefined) {
    const pct = detectarPorcentajeAnticipo(limpio);
    if (pct !== null && salida.costo) {
      salida.anticipo = Math.round(salida.costo * pct / 100);
      fuente.anticipo = `${pct}% del costo (forma de pago)`;
    }
  }
  if (salida.anticipo !== undefined && !fuente.anticipo) {
    fuente.anticipo = "forma de pago";
  }
  return salida;
}
function rangoDeFechas(texto) {
  const m = texto.match(/del?\s+(\d{1,2})\s*(?:de\s*)?([a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+)?\s*(?:de\s*)?(\d{4})?\s*(?:al|hasta|a)\s+(\d{1,2})\s*(?:de\s*)?([a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]+)?\s*(?:de\s*)?(\d{4})?/i);
  if (!m)
    return {};
  const mesNombre = norm(m[2] ?? "");
  const mes2 = norm(m[5] ?? "");
  const mes = MESES[mesNombre] ?? MESES[mes2];
  const anio = m[3] ? Number(m[3]) : m[6] ? Number(m[6]) : undefined;
  if (!mes || !anio)
    return {};
  return { inicio: iso(anio, mes, Number(m[1])), fin: iso(anio, mes, Number(m[4])) };
}
function limpiarNombre(v) {
  return v.replace(/^[\s:\-\u2022*]+|[\s:\-\u2022*]+$/g, "").replace(/\s{2,}/g, " ").trim();
}
function limpiarTelefono(v) {
  const t = v.replace(/[^\d\s()+-]/g, "").replace(/\s{2,}/g, " ").trim();
  return t.length > 40 ? t.slice(0, 40) : t;
}
export {
  analizarPropuesta,
  limpiarTelefono,
  parseFecha,
  parseMonto
};
