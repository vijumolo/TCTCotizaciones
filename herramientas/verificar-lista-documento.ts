/**
 * Verifica el listado simplificado (Ref, Contacto, Evento) y la vista de la
 * propuesta completa (el documento tal como se leyo, con sus imagenes).
 *
 *   bun herramientas/verificar-lista-documento.ts
 *
 * Requiere el servidor local arriba (ver-app.bat) y Chrome en 9222.
 * Usa un documento de pruebas/ para no depender de archivos externos.
 */
import { CDP, newTarget } from "./lib-cdp.ts";
import { join } from "node:path";

const APP = "http://127.0.0.1:8787";
let fallos = 0;
function log(n: string, ok: boolean, d = "") {
  console.log(`${ok ? "OK  " : "FALLA"} ${n}${d ? " · " + d : ""}`);
  if (!ok) fallos++;
}

const t = await newTarget(APP);
const c = await CDP.connect(t.webSocketDebuggerUrl);
await c.send("Page.enable");
await c.send("Runtime.enable");
await c.send("Network.enable");
await c.send("Network.setCacheDisabled", { cacheDisabled: true });
await c.send("Page.navigate", { url: APP + "/index.html?v=" + Date.now() });
await c.waitFor(`document.readyState === 'complete'`, 20000);
await Bun.sleep(3000);

// 1) El lector arma la propuesta completa (HTML con texto y tablas).
const ruta = join(import.meta.dir, "..", "pruebas", "propuesta-trail-laguna.docx");
const b64 = Buffer.from(await Bun.file(ruta).arrayBuffer()).toString("base64");
const lectura = await c.eval(`(async () => {
  const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), function(ch){ return ch.charCodeAt(0); });
  const f = new File([bin], 'propuesta-trail-laguna.docx');
  const r = await window.TCT_API.importar(f, { guardar: false });
  return JSON.stringify({ htmlLen: (r.documento_html || '').length, parrafos: ((r.documento_html||'').match(/<p>/g)||[]).length });
})()`);
const g: any = (() => { try { return JSON.parse(String(lectura)); } catch { return {}; } })();
log("el lector arma la propuesta completa (HTML)", g.htmlLen > 200 && g.parrafos > 5, "htmlLen=" + g.htmlLen + " parrafos=" + g.parrafos);

// 2) Guardar: debe funcionar con o sin las reglas nuevas publicadas.
const guardado = await c.eval(`(async () => {
  const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), function(ch){ return ch.charCodeAt(0); });
  const f = new File([bin], 'propuesta-trail-laguna.docx');
  try {
    const r = await window.TCT_API.importar(f, { guardar: true });
    return JSON.stringify({ ok: true, id: r.propuesta && r.propuesta.id, htmlLen: (r.propuesta && r.propuesta.documento_html || '').length });
  } catch (e) { return JSON.stringify({ ok: false, error: String(e && e.message || e).slice(0, 140) }); }
})()`);
const gs: any = (() => { try { return JSON.parse(String(guardado)); } catch { return {}; } })();
log("guardar no falla", gs.ok === true, gs.ok ? "htmlLen=" + gs.htmlLen : "ERROR: " + gs.error);
const conReglasNuevas = gs.ok === true && gs.htmlLen > 200;
console.log(conReglasNuevas
  ? "     -> las reglas de Firestore permiten el documento completo"
  : "     -> reglas aun SIN publicar: se guardo sin la vista completa (no rompe la app)");

// 3) La lista muestra solo Ref, Contacto y Evento.
await c.eval(`document.getElementById('btn-refrescar').click()`);
await Bun.sleep(2500);
const cols = await c.eval(`document.querySelectorAll('.table-head button[data-orden]').length`);
log("cabecera con 3 columnas", Number(cols) === 3, "botones=" + cols);
const fila = await c.eval(`(function(){ var f=document.querySelector('#lista-propuestas .result'); if(!f) return '{}'; return JSON.stringify({ ref: !!f.querySelector('.r-ref'), contacto: !!f.querySelector('.r-contacto'), evento: !!f.querySelector('.r-evento'), fechas: !!f.querySelector('.r-fechas'), valor: !!f.querySelector('.r-valor') }); })()`);
const f: any = (() => { try { return JSON.parse(String(fila)); } catch { return {}; } })();
log("fila con Ref, Contacto y Evento", f.ref && f.contacto && f.evento);
log("fila sin Fechas ni Valor", f.fechas === false && f.valor === false);

// 4) El detalle muestra el bloque 'Propuesta completa'.
if (gs.id) {
  await c.eval(`(async () => {
    var ls = await window.TCT_API.propuestas(new URLSearchParams());
    var p = ls.find(function(x){ return x.contacto === 'Laura Mendoza Restrepo'; });
    if (p) window.__tctId = p.id;
  })()`);
  await c.eval(`(function(){ var f=document.querySelector('#lista-propuestas .result'); if(f) f.click(); })()`);
  await c.waitFor(`!document.getElementById('detalle').hasAttribute('hidden')`, 12000);
  await Bun.sleep(1200);
  const v = await c.eval(`JSON.stringify({ wrap: !document.getElementById('detalle-doc-wrap').hasAttribute('hidden'), chars: document.getElementById('detalle-doc').textContent.trim().length, tablas: document.querySelectorAll('#detalle-doc table').length })`);
  const vv: any = (() => { try { return JSON.parse(String(v)); } catch { return {}; } })();
  if (conReglasNuevas) {
    log("el detalle muestra 'Propuesta completa'", vv.wrap === true && vv.chars > 100, "chars=" + vv.chars);
  } else {
    console.log("     -> (el bloque del documento se vera cuando las reglas esten publicadas)");
  }
  await c.eval(`document.getElementById('detalle-cerrar').click()`);
  await Bun.sleep(300);
}

// 5) Limpieza.
await c.eval(`(async () => { var ls = await window.TCT_API.propuestas(new URLSearchParams()); var p = ls.find(function(x){ return x.contacto === 'Laura Mendoza Restrepo'; }); if (p) await window.TCT_API.eliminar(p.id); })()`);
const limpio = await c.eval(`(async () => { var ls = await window.TCT_API.propuestas(new URLSearchParams()); return ls.filter(function(x){ return x.contacto === 'Laura Mendoza Restrepo'; }).length; })()`);
log("propuesta de prueba borrada", Number(limpio) === 0, "quedan=" + limpio);

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
