/**
 * Valida las reglas de Firestore contra el EMULADOR (no toca la base real).
 *
 * Requiere el emulador de Firestore (y de Auth para la fase 2) corriendo:
 *
 *   firebase emulators:start --only firestore,auth --project tct-reglas-prueba
 *
 * Y que firebase.json apunte la regla que se va a probar:
 *   - firestore.rules        -> para la FASE 1
 *   - firestore.rules-sesion -> para la FASE 2
 *
 * Uso:
 *   FASE=1 bun herramientas/validar-reglas.ts
 *   FASE=2 bun herramientas/validar-reglas.ts
 *
 * Puerto por defecto del emulador: Firestore 8080, Auth 9099.
 */
const PROJ = process.env.EMU_PROJECT || "tct-reglas-prueba";
const BASE = `http://127.0.0.1:${process.env.EMU_FIRESTORE || 8080}/v1`;
const AUTH = `http://127.0.0.1:${process.env.EMU_AUTH || 9099}`;
const COL = "propuestas_cronometrada_tct";
const FASE = process.env.FASE || "1";

let fallos = 0;
function check(nombre: string, ok: boolean, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "OK   " : "FALLA"} ${nombre}${detalle ? " · " + detalle : ""}`);
}

function aCampos(o: Record<string, any>) {
  const s: Record<string, any> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined) s[k] = { nullValue: null };
    else if (typeof v === "string") s[k] = { stringValue: v };
    else if (typeof v === "number") s[k] = Number.isInteger(v) ? { integerValue: v } : { doubleValue: v };
    else s[k] = { stringValue: String(v) };
  }
  return s;
}

function cabeceras(token?: string): Record<string, string> {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  return h;
}

async function tokenAnonimo(): Promise<string> {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const j: any = await r.json();
  if (!j.idToken) throw new Error("Auth no devolvio token: " + JSON.stringify(j).slice(0, 200));
  return j.idToken as string;
}

async function crear(fields: Record<string, any>, token?: string) {
  const r = await fetch(`${BASE}/projects/${PROJ}/databases/(default)/documents/${COL}?key=fake`, {
    method: "POST",
    headers: cabeceras(token),
    body: JSON.stringify({ fields: aCampos(fields) }),
  });
  return { ok: r.ok, status: r.status, json: r.ok ? await r.json() : null };
}
async function leerUno(id: string, token?: string) {
  const r = await fetch(`${BASE}/projects/${PROJ}/databases/(default)/documents/${COL}/${id}?key=fake`, { headers: cabeceras(token) });
  return r.ok;
}
async function borrar(id: string, token?: string) {
  const r = await fetch(`${BASE}/projects/${PROJ}/databases/(default)/documents/${COL}/${id}?key=fake`, { method: "DELETE", headers: cabeceras(token) });
  return r.ok;
}
async function escribirOtra(coleccion: string, token?: string) {
  const r = await fetch(`${BASE}/projects/${PROJ}/databases/(default)/documents/${coleccion}?key=fake`, {
    method: "POST",
    headers: cabeceras(token),
    body: JSON.stringify({ fields: aCampos({ x: "y" }) }),
  });
  return r.ok;
}

const VALIDA = {
  ref: "COT-2026-0001", contacto: "Prueba", evento: "Evento",
  costo: 1000, alojamiento: "Por definir", anticipo: 500, estado: "Borrador",
  creado_en: "2026-12-03T00:00:00Z", actualizado_en: "2026-12-03T00:00:00Z",
};

if (FASE === "1") {
  console.log("=== FASE 1: firestore.rules (sin sesion) ===");
  const c = await crear(VALIDA);
  check("crear valido (sin sesion)", c.ok, "HTTP " + c.status);
  if (c.ok) check("borrar (sin sesion)", await borrar(c.json.name.split("/").pop()));
  const invalidos: Array<[string, Record<string, any>]> = [
    ["campos faltantes", { ref: "X1", contacto: "P", evento: "E" }],
    ["campo inventado", { ...VALIDA, basura: "no" }],
    ["costo con texto", { ...VALIDA, costo: "mucho" }],
    ["costo negativo", { ...VALIDA, costo: -5 }],
    ["contacto vacio", { ...VALIDA, contacto: "" }],
    ["sin ref", { ...VALIDA, ref: undefined }],
    ["ref muy corta", { ...VALIDA, ref: "X" }],
    ["notas enormes", { ...VALIDA, notas: "x".repeat(5000) }],
    ["documento_html enorme", { ...VALIDA, documento_html: "x".repeat(910000) }],
  ];
  for (const [nombre, datos] of invalidos) {
    check("rechaza invalido: " + nombre, !(await crear(datos)).ok);
  }
  // El documento completo (con imagenes) debe aceptarse: es la vista de la
  // propuesta leida. Y un null tambien (propuestas creadas a mano).
  const conDoc = await crear({ ...VALIDA, documento_html: "<p>Hola</p>" });
  check("acepta documento_html (vista completa)", conDoc.ok, "HTTP " + conDoc.status);
  if (conDoc.ok) check("borra la de documento_html", await borrar(conDoc.json.name.split("/").pop()));
  const conDocNull = await crear({ ...VALIDA, documento_html: null });
  check("acepta documento_html nulo", conDocNull.ok, "HTTP " + conDocNull.status);
  if (conDocNull.ok) await borrar(conDocNull.json.name.split("/").pop());
  check("rechaza otra coleccion", !(await escribirOtra("otra_coleccion")));
} else {
  console.log("=== FASE 2: firestore.rules-sesion (con sesion) ===");
  check("sin sesion: rechaza crear", !(await crear(VALIDA)).ok);
  check("sin sesion: rechaza leer", !(await leerUno("inexistente")));
  const token = await tokenAnonimo();
  const cCon = await crear(VALIDA, token);
  check("con sesion: crea valido", cCon.ok, "HTTP " + cCon.status);
  if (cCon.ok) check("con sesion: borra", await borrar(cCon.json.name.split("/").pop(), token));
  check("con sesion: sigue rechazando invalidos", !(await crear({ ref: "X1", contacto: "P", evento: "E" }, token)).ok);
}

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
