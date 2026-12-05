/* =========================================================
   Cotizaciones TCT · almacenamiento para el sitio publicado
   =========================================================
   En Vercel la app se publica como sitio estatico (sin servidor).
   Este modulo habla directo con Cloud Firestore por su API REST y
   expone en window.TCT_API las mismas operaciones que hacia el
   servidor Bun, para que app.js no cambie de forma:

     plantillas()  propuestas(params)  resumen()  baseDatos()
     obtener(id)   crear(datos)  actualizar(id,datos)  eliminar(id)
     importar(archivo,{guardar,id})   exportarCsv(params)

   Si Firestore no responde (sin internet), se usa un respaldo en el
   propio navegador (localStorage) para no perder el trabajo: el pie
   de la app avisa cual de los dos se esta usando.
   ========================================================= */
import { analizarPropuesta } from "./tct-analisis.js";
import { leerDocumento } from "./tct-documentos.js";

const COLECCION = (window.TCT && window.TCT.coleccion) || "propuestas_cronometrada_tct";
const CFG = (window.TCT && window.TCT.firebase) || {};
const EXIGIR_SESION = !!(window.TCT && window.TCT.exigirSesion);
const API = "https://firestore.googleapis.com/v1";
const CLAVE_RESPALDO = "tct-propuestas-respaldo";

const ESTADOS = ["A considerar", "Revisado", "Enviado"];
const DEPORTES = ["Trail Running", "Running", "MTB Ciclismo", "Ruta Ciclismo", "CRI", "CRE", "Duatlon", "Triatlon", "Otro"];
const CHIPS = ["No Retornable", "Retornable", "Por definir"];
const ALOJAMIENTOS = ["Si", "No", "Por definir"];

// Estados de versiones anteriores: se convierten al estado nuevo para que las
// propuestas ya guardadas se vean con el nombre actual. Clave = texto
// normalizado (minusculas, sin tildes ni signos).
const ALIAS_ESTADO = {
  "borrador": "A considerar",
  "a considerar": "A considerar",
  "por considerar": "A considerar",
  "nueva": "A considerar",
  "revisado": "Revisado",
  "en negociacion": "Revisado",
  "revisar": "Revisado",
  "enviado": "Enviado",
  "enviada": "Enviado",
  "aceptada": "Enviado",
};

function normalizarEstado(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "A considerar";
  if (ESTADOS.includes(s)) return s;
  const clave = s.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return ALIAS_ESTADO[clave] || "A considerar";
}

// Valores que quedaron de versiones anteriores (o vienen escritos a mano):
// se convierten al nombre de la lista actual para que el filtro y el editor
// los reconozcan. Clave = texto normalizado (minusculas, sin tildes ni signos).
const ALIAS_DEPORTE = {
  "mtb": "MTB Ciclismo",
  "bici de montana": "MTB Ciclismo",
  "bicicleta de montana": "MTB Ciclismo",
  "mountain bike": "MTB Ciclismo",
  "ciclismo mtb": "MTB Ciclismo",
  "ciclismo": "Ruta Ciclismo",
  "ciclismo ruta": "Ruta Ciclismo",
  "ruta": "Ruta Ciclismo",
  "road race": "Ruta Ciclismo",
  "cri": "CRI",
  "c r i": "CRI",
  "contra reloj individual": "CRI",
  "cre": "CRE",
  "c r e": "CRE",
  "contra reloj equipos": "CRE",
  "contra reloj por equipos": "CRE",
  "duathlon": "Duatlon",
  "triathlon": "Triatlon",
  "trail": "Trail Running",
  "trail run": "Trail Running",
  "carrera": "Running",
  "atletismo": "Running",
  "canicross": "Otro",
  "ultra": "Otro",
  "senderismo": "Otro",
};

function normalizarDeporte(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return s;
  if (DEPORTES.includes(s)) return s;
  const clave = s.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return ALIAS_DEPORTE[clave] || s;
}

/* ---------------------- Conversion Firestore REST --------------------- */

function valorDeCampo(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(valorDeCampo);
  if ("mapValue" in v) {
    const o = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) o[k] = valorDeCampo(val);
    return o;
  }
  return null;
}

function aCampo(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: v } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aCampo) } };
  return { mapValue: { fields: aCampos(v) } };
}

function aCampos(o) {
  const salida = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined) continue;
    salida[k] = aCampo(v);
  }
  return salida;
}

function aObjeto(doc) {
  if (!doc || !doc.fields) return null;
  const salida = { id: doc.name.split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields)) salida[k] = valorDeCampo(v);
  // Los estados viejos ("Borrador", "Enviada"...) se muestran con el nombre
  // actual ("A considerar", "Enviado"...), sin reescribir la base.
  if (salida.estado) salida.estado = normalizarEstado(salida.estado);
  return salida;
}

/* ----------------------------- Transporte ----------------------------- */

let usarRespaldo = false;

/* ------------------------- Sesion (privacidad) ------------------------ *
 * Opcional. Solo se activa con `exigirSesion: true` en config.js. Cuando
 * esta activa, la app inicia sesion anonima en Firebase y envia el token
 * en cada consulta, para que las reglas privadas de Firestore la acepten.
 * Si no esta activa, todo funciona igual que antes (sin sesion).
 * ---------------------------------------------------------------------- */

let tokenSesion = null;
let sesionPromise = null;

async function iniciarSesion() {
  if (!EXIGIR_SESION) return null;
  if (tokenSesion) return tokenSesion;
  if (!sesionPromise) {
    sesionPromise = fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(CFG.apiKey)}`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }) }
    ).then((r) => r.json()).then((j) => {
      if (!j.idToken) throw new Error(
        "No se pudo iniciar sesion en la base. Si acabas de hacer privada la app, " +
        "revisa que el inicio de sesion 'Anonimo' este activado en la consola de Firebase. " +
        "(Detalle: " + (j.error?.message || "respuesta vacia") + ")");
      tokenSesion = j.idToken;
      return tokenSesion;
    }).catch((e) => {
      sesionPromise = null;
      throw e;
    });
  }
  return sesionPromise;
}

function peticion(metodo, ruta, cuerpo, conSesion = true) {
  const sep = ruta.includes("?") ? "&" : "?";
  const cabeceras = { "content-type": "application/json" };
  const armar = (token) => {
    const auth = token ? `&auth=${token}` : "";
    const url = `${API}/projects/${CFG.projectId}/databases/(default)/documents${ruta}${sep}key=${encodeURIComponent(CFG.apiKey)}${auth}`;
    return fetch(url, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  };
  const conToken = () => (conSesion ? iniciarSesion().then(armar) : Promise.resolve(armar(null)));
  return conToken().then((r) => {
    if (!r.ok) {
      return r.text().then((t) => { throw new Error(`Firestore ${r.status}: ${t.slice(0, 300)}`); });
    }
    return r.status === 204 ? null : r.json();
  });
}

/* --------------------------- Respaldo local --------------------------- */

function leerRespaldo() {
  try { return JSON.parse(localStorage.getItem(CLAVE_RESPALDO) || "[]"); } catch { return []; }
}

function guardarRespaldo(filas) {
  try { localStorage.setItem(CLAVE_RESPALDO, JSON.stringify(filas)); } catch { /* sin espacio */ }
}

/* ------------------------------ Lecturas ------------------------------ */

let cacheFilas = null;

export function invalidarCache() { cacheFilas = null; }

async function listarCrudo() {
  if (cacheFilas) return cacheFilas;
  // Si se exige sesion, esta DEBE funcionar. Un fallo aqui es de configuracion
  // (por ejemplo, falta activar el inicio de sesion anonimo en Firebase), no de
  // red: se avisa claro en vez de mostrar datos viejos en silencio.
  if (EXIGIR_SESION) await iniciarSesion();
  try {
    const r = await peticion("POST", ":runQuery", {
      structuredQuery: { from: [{ collectionId: COLECCION }] },
    });
    const filas = (Array.isArray(r) ? r : []).map((f) => aObjeto(f.document)).filter(Boolean);
    usarRespaldo = false;
    cacheFilas = filas;
    guardarRespaldo(filas);
    return filas;
  } catch (e) {
    console.warn("[tienda] Firestore no respondio, se usa el respaldo local:", e.message);
    usarRespaldo = true;
    return leerRespaldo();
  }
}


/* ------------------------------ Filtros ------------------------------- */

export async function listar(filtros) {
  let filas = (await listarCrudo()).slice();
  const f = filtros || {};

  if (f.q) {
    const q = f.q.toLowerCase();
    filas = filas.filter((p) => [p.contacto, p.evento, p.ciudad, p.ref, p.telefono, p.notas]
      .some((v) => String(v || "").toLowerCase().includes(q)));
  }
  if (f.estado) filas = filas.filter((p) => p.estado === f.estado);
  if (f.deporte) filas = filas.filter((p) => p.deporte === f.deporte);
  if (f.chip) filas = filas.filter((p) => p.chip === f.chip);
  if (f.alojamiento) filas = filas.filter((p) => p.alojamiento === f.alojamiento);
  if (f.ciudad) { const c = f.ciudad.toLowerCase(); filas = filas.filter((p) => String(p.ciudad || "").toLowerCase().includes(c)); }
  if (f.desde) filas = filas.filter((p) => (p.fecha_inicio || "") >= f.desde);
  if (f.hasta) filas = filas.filter((p) => (p.fecha_inicio || "") <= f.hasta);
  if (f.minCosto !== undefined) filas = filas.filter((p) => Number(p.costo) >= f.minCosto);
  if (f.maxCosto !== undefined) filas = filas.filter((p) => Number(p.costo) <= f.maxCosto);

  const campo = f.orden || "fecha_inicio";
  const dir = f.dir === "desc" ? -1 : 1;
  filas.sort((a, b) => {
    const va = a[campo], vb = b[campo];
    if (va === null || va === undefined || va === "") return 1;
    if (vb === null || vb === undefined || vb === "") return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
    return String(va).localeCompare(String(vb), "es") * dir;
  });

  const limite = Math.min(Math.max(f.limite || 200, 1), 1000);
  const offset = Math.max(f.offset || 0, 0);
  return filas.slice(offset, offset + limite);
}

export async function obtener(id) {
  const enCache = (await listarCrudo()).find((p) => String(p.id) === String(id));
  if (enCache && usarRespaldo) return enCache;
  try {
    const doc = await peticion("GET", `/${COLECCION}/${encodeURIComponent(id)}`);
    return aObjeto(doc);
  } catch {
    return enCache || null;
  }
}

/* ----------------------------- Utilidades ----------------------------- */

function ahora() { return new Date().toISOString(); }

/** Detecta un rechazo de reglas de Firestore (permiso denegado). */
function esPermisoDenegado(e) {
  const m = String((e && e.message) || e || "");
  return /PERMISSION_DENIED|Missing or insufficient permissions|403/i.test(m);
}

function limpiar(v, max) {
  const s = typeof v === "string" ? v.trim() : "";
  return s.slice(0, max || 500);
}

/** Depura y valida los campos antes de guardar, igual que el servidor. */
function preparar(datos, actual) {
  const salida = {};
  if (typeof datos.ref === "string" && datos.ref.trim()) salida.ref = limpiar(datos.ref, 60);
  const editables = ["contacto", "telefono", "evento", "ciudad", "deporte", "chip",
    "fecha_inicio", "fecha_fin", "costo", "alojamiento", "anticipo", "estado", "notas", "archivo_nombre", "documento_html"];
  for (const campo of editables) {
    if (!(campo in datos)) continue;
    if (campo === "costo" || campo === "anticipo") {
      const n = Number(String(datos[campo] ?? "").replace(/[^\d.-]/g, ""));
      salida[campo] = Number.isFinite(n) ? n : 0;
    } else if (campo === "alojamiento") {
      salida[campo] = ALOJAMIENTOS.includes(datos[campo]) ? datos[campo] : (actual && actual.alojamiento) || "Por definir";
    } else if (campo === "estado") {
      salida[campo] = normalizarEstado(datos[campo] || (actual && actual.estado) || "A considerar");
    } else if (campo === "deporte") {
      salida[campo] = limpiar(normalizarDeporte(datos[campo]), 60) || null;
    } else if (campo === "documento_html") {
      // El documento completo (con imagenes) puede ser largo; se guarda aparte
      // del limite normal de los campos de texto. Si viene vacio no se envia,
      // para no invalidar el guardado con las reglas viejas.
      const h = limpiar(datos[campo], 700000);
      if (h) salida[campo] = h;
    } else {
      salida[campo] = limpiar(datos[campo], 4000) || null;
    }
  }
  return salida;
}

async function siguienteRef() {
  const anio = new Date().getFullYear();
  const filas = await listarCrudo();
  let mayor = 0;
  for (const p of filas) {
    const n = Number(String(p.ref || "").split("-").pop());
    if (Number.isFinite(n) && n > mayor) mayor = n;
  }
  return `COT-${anio}-${String(mayor + 1).padStart(4, "0")}`;
}

/* ----------------------------- Escrituras ----------------------------- */

/** Crea una propuesta. Devuelve el registro con su id de Firestore. */
export async function crear(datos) {
  const ahoraIso = ahora();
  const ref = (typeof datos.ref === "string" && datos.ref.trim()) || await siguienteRef();
  const registro = {
    ref,
    contacto: datos.contacto || "Sin nombre",
    telefono: datos.telefono || null,
    evento: datos.evento || "Sin evento",
    ciudad: datos.ciudad || null,
    deporte: datos.deporte || null,
    chip: datos.chip || null,
    fecha_inicio: datos.fecha_inicio || null,
    fecha_fin: datos.fecha_fin || null,
    costo: Number(datos.costo) || 0,
    alojamiento: datos.alojamiento || "Por definir",
    anticipo: Number(datos.anticipo) || 0,
    estado: normalizarEstado(datos.estado),
    notas: datos.notas || null,
    archivo_nombre: datos.archivo_nombre || null,
    creado_en: ahoraIso,
    actualizado_en: ahoraIso,
  };
  // El documento completo (con imagenes) solo se guarda si hay algo; asi la
  // creacion manual sigue funcionando igual.
  if (datos.documento_html) registro.documento_html = datos.documento_html;
  const r = await peticion("POST", `/${COLECCION}`, { fields: aCampos(registro) });
  const id = r.name.split("/").pop();
  invalidarCache();
  return { ...registro, id };
}

/** Actualiza una propuesta existente. */
export async function actualizar(id, datos) {
  // Se normaliza el deporte tambien aqui: el editor manda el valor directo
  // (sin pasar por preparar), y asi nunca queda un nombre viejo guardado.
  if (datos && "deporte" in datos && datos.deporte) datos = { ...datos, deporte: normalizarDeporte(datos.deporte) };
  if (datos && "estado" in datos && datos.estado) datos = { ...datos, estado: normalizarEstado(datos.estado) };
  const campos = Object.keys(datos).filter((k) => datos[k] !== undefined && k !== "id");
  if (!campos.length) return obtener(id);
  const mascara = campos.map((c) => `updateMask.fieldPaths=${encodeURIComponent(c)}`).join("&");
  await peticion("PATCH", `/${COLECCION}/${encodeURIComponent(id)}?${mascara}`, {
    fields: aCampos({ ...datos, actualizado_en: ahora() }),
  });
  invalidarCache();
  return obtener(id);
}

/** Elimina una propuesta. Devuelve true si borro algo. */
export async function eliminar(id) {
  const actual = await obtener(id);
  if (!actual) return false;
  await peticion("DELETE", `/${COLECCION}/${encodeURIComponent(id)}`);
  invalidarCache();
  return true;
}

/* ------------------------------ Resumen ------------------------------- */

async function resumen() {
  const filas = await listarCrudo();
  const porEstado = new Map(), porDeporte = new Map(), porCiudad = new Map();
  let costoTotal = 0, anticipoTotal = 0, sinTelefono = 0, proximos30 = 0;
  const hoy = new Date().toISOString().slice(0, 10);
  const en30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  for (const p of filas) {
    costoTotal += Number(p.costo) || 0;
    anticipoTotal += Number(p.anticipo) || 0;
    if (!p.telefono) sinTelefono++;
    if (p.fecha_inicio && p.fecha_inicio >= hoy && p.fecha_inicio <= en30) proximos30++;

    const e = porEstado.get(p.estado) || { estado: p.estado, n: 0, costo: 0 };
    e.n++; e.costo += Number(p.costo) || 0; porEstado.set(p.estado, e);

    if (p.deporte) { const d = porDeporte.get(p.deporte) || { deporte: p.deporte, n: 0 }; d.n++; porDeporte.set(p.deporte, d); }
    if (p.ciudad) { const c = porCiudad.get(p.ciudad) || { ciudad: p.ciudad, n: 0 }; c.n++; porCiudad.set(p.ciudad, c); }
  }

  const ordenadas = filas.filter((p) => p.fecha_inicio)
    .sort((a, b) => String(a.fecha_inicio).localeCompare(String(b.fecha_inicio)));
  const proximas = ordenadas.slice(0, 6).map((p) => ({
    id: p.id, ref: p.ref, evento: p.evento, ciudad: p.ciudad,
    fecha_inicio: p.fecha_inicio, costo: p.costo, estado: p.estado,
  }));

  return {
    total: filas.length,
    costo_total: costoTotal,
    anticipo_total: anticipoTotal,
    por_estado: [...porEstado.values()].sort((a, b) => b.n - a.n),
    por_deporte: [...porDeporte.values()].sort((a, b) => b.n - a.n),
    por_ciudad: [...porCiudad.values()].sort((a, b) => b.n - a.n).slice(0, 12),
    proximos_eventos: proximas,
    sin_telefono: sinTelefono,
    eventos_proximos_30d: proximos30,
  };
}

async function baseDatos() {
  const filas = await listarCrudo();
  return {
    backend: usarRespaldo ? "respaldo-navegador" : "firestore",
    detalle: usarRespaldo
      ? "Respaldo en este navegador (Firestore no responde)"
      : `Cloud Firestore · proyecto ${CFG.projectId} (web)`,
    motor: usarRespaldo ? "Respaldo local del navegador" : "Cloud Firestore (Firebase)",
    gratuita: true,
    requiere_cuenta: !usarRespaldo,
    requiere_navegador: true,
    proyecto: CFG.projectId || null,
    ruta: null,
    tabla: COLECCION,
    propuestas: filas.length,
    firebase_configurado: !usarRespaldo,
    firebase_motivo: usarRespaldo ? "Firestore no respondio; se usa el respaldo del navegador." : null,
  };
}

function exportarCsv(filas) {
  const cabeceras = ["Ref", "Contacto", "Teléfono", "Evento", "Ciudad", "Deporte", "Chip", "Inicio", "Fin", "Costo", "Alojamiento", "Anticipo", "Estado"];
  const lineas = filas.map((f) =>
    [f.ref, f.contacto, f.telefono || "", f.evento, f.ciudad || "", f.deporte || "", f.chip || "",
      f.fecha_inicio || "", f.fecha_fin || "", f.costo, f.alojamiento, f.anticipo, f.estado]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"));
  return "\ufeff" + [cabeceras.join(";"), ...lineas].join("\r\n");
}


/* ------------------------------ Importar ------------------------------ */

/**
 * Lee un archivo (Word/PDF/texto) en el navegador, extrae los datos y, con
 * guardar=true, crea la propuesta. Replica la respuesta de /api/importar.
 */
async function importarArchivo(archivo, guardar, id) {
  const nombre = archivo.name || "documento";
  const ext = (nombre.toLowerCase().split(".").pop() || "").trim();
  if (!["docx", "doc", "pdf", "txt", "md", "rtf"].includes(ext)) {
    throw new Error("Formato no soportado. Se aceptan .docx, .doc, .pdf, .txt y .rtf.");
  }

  const datos = new Uint8Array(await archivo.arrayBuffer());
  const lectura = await leerDocumento(ext, datos);
  if (!lectura.texto.trim()) {
    throw new Error("El archivo no tiene texto legible. Si es un PDF escaneado, hay que pasarlo a texto o escribir los datos a mano.");
  }

  const detectado = analizarPropuesta(lectura.texto, lectura.metodo);
  let propuesta = null;

  if (id) {
    const actual = await obtener(id);
    if (!actual) throw new Error("La propuesta que se quiere actualizar no existe.");
    const cambios = {};
    for (const [k, v] of Object.entries(detectado)) {
      if (k === "campos_fuente" || k === "texto" || k === "metodo") continue;
      if (v === undefined || v === null || v === "") continue;
      cambios[k] = v;
    }
    cambios.archivo_nombre = nombre;
    const cuerpo = preparar(cambios, actual);
    if (lectura.html) {
      try {
        propuesta = await actualizar(id, { ...cuerpo, documento_html: lectura.html });
      } catch (e) {
        if (!esPermisoDenegado(e)) throw e;
        propuesta = await actualizar(id, cuerpo);
      }
    } else {
      propuesta = await actualizar(id, cuerpo);
    }
  } else if (guardar) {
    const cuerpo = preparar({
      contacto: detectado.contacto, telefono: detectado.telefono, evento: detectado.evento,
      ciudad: detectado.ciudad, deporte: detectado.deporte, chip: detectado.chip,
      fecha_inicio: detectado.fecha_inicio, fecha_fin: detectado.fecha_fin,
      costo: detectado.costo, alojamiento: detectado.alojamiento, anticipo: detectado.anticipo,
      notas: detectado.notas, archivo_nombre: nombre,
    });
    if (lectura.html) {
      // Se intenta guardar tambien el documento completo. Si las reglas de
      // Firestore aun no permiten ese campo, la propuesta se guarda igual
      // (sin la vista completa) en vez de fallar la importacion.
      try {
        propuesta = await crear({ ...cuerpo, documento_html: lectura.html });
      } catch (e) {
        if (!esPermisoDenegado(e)) throw e;
        propuesta = await crear(cuerpo);
      }
    } else {
      propuesta = await crear(cuerpo);
    }
  }

  return { detectado, documento_html: lectura.html, archivo: { nombre, metodo: lectura.metodo, guardado_en: null }, propuesta };
}

/* ------------------------- API compatible con app.js ------------------ */

function leerFiltrosDeQuery(params) {
  const t = (k) => (params.get(k) || "").trim();
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : undefined; };
  return {
    q: t("q"), estado: t("estado"), deporte: t("deporte"), chip: t("chip"),
    alojamiento: t("alojamiento"), ciudad: t("ciudad"), desde: t("desde"), hasta: t("hasta"),
    minCosto: params.get("min_costo") ? num(params.get("min_costo")) : undefined,
    maxCosto: params.get("max_costo") ? num(params.get("max_costo")) : undefined,
    orden: t("orden") || "fecha_inicio",
    dir: t("dir") === "desc" ? "desc" : "asc",
    limite: num(params.get("limite")) || 200,
    offset: num(params.get("offset")) || 0,
  };
}

window.TCT_API = {
  plantillas: () => Promise.resolve({ estados: ESTADOS, deportes: DEPORTES, chips: CHIPS, alojamientos: ALOJAMIENTOS }),
  propuestas: (params) => listar(leerFiltrosDeQuery(params || new URLSearchParams())),
  resumen: () => resumen(),
  baseDatos: () => baseDatos(),
  obtener: (id) => obtener(id),
  crear: (datos) => crear(preparar(datos, null)),
  actualizar: (id, datos) => actualizar(id, datos),
  eliminar: (id) => eliminar(id),
  importar: (archivo, opciones) => importarArchivo(archivo, !!(opciones && opciones.guardar), opciones && opciones.id),
  exportarCsv: (params) => listar(leerFiltrosDeQuery(params || new URLSearchParams())).then(exportarCsv),
};
