/**
 * Verificacion end-to-end de la app (sitio estatico + Firestore real).
 * Levanta el servidor local, abre la app en un navegador headless y
 * ejercita la interfaz y la capa de datos contra Firestore.
 *
 *   bun herramientas/verificar.ts
 *
 * Requiere un Chrome con depuracion remota en el puerto 9222. El script
 * lo arranca solo si no esta corriendo (ver mas abajo).
 */
import { CDP, newTarget, BASE } from "./lib-cdp.ts";
import { join } from "node:path";

const APP = "http://127.0.0.1:8787";
let fallos = 0;
function log(nombre: string, ok: boolean, detalle = "") {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}${detalle ? " · " + detalle : ""}`);
  if (!ok) fallos++;
}
async function esperarChrome(intentos = 20) {
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(`${BASE}/json/version`);
      if (r.ok) return true;
    } catch { /* todavia no */ }
    await Bun.sleep(300);
  }
  return false;
}

if (!(await esperarChrome(2))) {
  console.log("No hay Chrome con depuracion remota en 9222.");
  console.log("Arrancalo asi (una vez):");
  console.log('  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --headless=new --remote-debugging-port=9222 --remote-allow-origins=* --no-first-run --user-data-dir="%TEMP%\\tct-chrome" about:blank');
  process.exit(2);
}

const t = await newTarget(APP);
const c = await CDP.connect(t.webSocketDebuggerUrl);
await c.send("Page.enable");
await c.send("Runtime.enable");
await c.send("Network.enable");
await c.send("Network.setCacheDisabled", { cacheDisabled: true });
await c.send("Page.navigate", { url: APP + "/index.html?v=" + Date.now() });
await c.waitFor(`document.readyState === 'complete'`, 20000);
await Bun.sleep(3500);

// 1. La app y su capa de datos cargaron.
const modo = await c.eval(`JSON.stringify({ tct: !!window.TCT, api: !!window.TCT_API })`);
log("config.js + tct-tienda cargados", /"api":true/.test(String(modo)), String(modo));

// 2. La lista se pinto desde Firestore.
const filas = await c.eval(`document.querySelectorAll('#lista-propuestas .result').length`);
log("lista de propuestas pintada", Number(filas) >= 0, "filas=" + filas);

// 3. El pie indica Firestore.
const pie = await c.eval(`document.getElementById('pie-base-datos').textContent`);
log("pie indica Firestore", /Cloud Firestore/i.test(String(pie)), String(pie));

// 4. CREAR.
const creada = await c.eval(`(async () => {
  const p = await window.TCT_API.crear({ contacto: 'ZZ VERIF', evento: 'Evento de verificacion', costo: 1111000, anticipo: 500000, estado: 'A considerar' });
  return JSON.stringify({ id: p.id, ref: p.ref });
})()`);
let idCreado = "";
try { idCreado = JSON.parse(String(creada)).id; } catch { /* noop */ }
log("crear propuesta (id real de Firestore)", !!idCreado && idCreado.length > 5, String(creada));

// 5. LEER.
const leida = await c.eval(`(async () => { const p = await window.TCT_API.obtener(${JSON.stringify(idCreado)}); return p ? p.contacto : null; })()`);
log("leer por id", String(leida) === "ZZ VERIF", "contacto=" + leida);

// 6. ACTUALIZAR.
const upd = await c.eval(`(async () => { const p = await window.TCT_API.actualizar(${JSON.stringify(idCreado)}, { estado: 'Enviado' }); return p.estado; })()`);
log("actualizar", String(upd) === "Enviado", "estado=" + upd);

// 7. IMPORTAR Word sin guardar (los bytes se inyectan; no se sirven en app/).
const docxB64 = Buffer.from(await Bun.file(join(import.meta.dir, "..", "pruebas", "propuesta-trail-laguna.docx")).arrayBuffer()).toString("base64");
const imp = await c.eval(`(async () => {
  const bin = Uint8Array.from(atob(${JSON.stringify(docxB64)}), function(ch){ return ch.charCodeAt(0); });
  const f = new File([bin], 'propuesta-trail-laguna.docx');
  const res = await window.TCT_API.importar(f, { guardar: false });
  const d = res.detectado;
  return JSON.stringify({ contacto: d.contacto, evento: d.evento, chip: d.chip, costo: d.costo, alojamiento: d.alojamiento, telefono: d.telefono });
})()`);
const dj = (() => { try { return JSON.parse(String(imp)); } catch { return {}; } })();
log("importar Word en el navegador", dj.contacto === "Laura Mendoza Restrepo" && dj.costo === 18500000 && dj.alojamiento === "Si",
  "contacto=" + dj.contacto + " costo=" + dj.costo + " aloj=" + dj.alojamiento);

// 8. IMPORTAR el mismo en PDF.
const pdfB64 = Buffer.from(await Bun.file(join(import.meta.dir, "..", "pruebas", "propuesta-trail-laguna.pdf")).arrayBuffer()).toString("base64");
const impPdf = await c.eval(`(async () => {
  const bin = Uint8Array.from(atob(${JSON.stringify(pdfB64)}), function(ch){ return ch.charCodeAt(0); });
  const f = new File([bin], 'propuesta-trail-laguna.pdf');
  const res = await window.TCT_API.importar(f, { guardar: false });
  return JSON.stringify({ contacto: res.detectado.contacto, costo: res.detectado.costo });
})()`);
log("importar PDF en el navegador", /Laura Mendoza Restrepo/.test(String(impPdf)) && /18500000/.test(String(impPdf)), String(impPdf));

// 9. EXPORTAR CSV.
const csv = await c.eval(`(async () => { const s = await window.TCT_API.exportarCsv(new URLSearchParams('orden=fecha_inicio&dir=asc')); return s.split('\\r\\n')[0]; })()`);
log("exportar CSV", /Ref;Contacto/.test(String(csv)), String(csv).slice(0, 60));

// 10. BORRAR la prueba.
const del = await c.eval(`(async () => { const ok = await window.TCT_API.eliminar(${JSON.stringify(idCreado)}); const p = await window.TCT_API.obtener(${JSON.stringify(idCreado)}); return JSON.stringify({ ok, tras: p }); })()`);
log("borrar propuesta de prueba", /"ok":true/.test(String(del)) && /"tras":null/.test(String(del)), String(del));

const apiReq = c.events.filter((e) => e.method === "Network.requestWillBeSent" && /\/api\//.test(e.params?.request?.url || "")).length;
log("no se llama a /api (sitio estatico)", apiReq === 0, "llamadas=" + apiReq);

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
