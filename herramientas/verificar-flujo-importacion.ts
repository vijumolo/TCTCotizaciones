/**
 * Verifica el flujo REAL de la interfaz de importacion: se sube el archivo por
 * el input de la pagina, se llena el formulario y se guarda con el boton. Al
 * final, la propuesta guardada debe tener su documento completo y el detalle
 * debe mostrarlo.
 *
 *   bun herramientas/verificar-flujo-importacion.ts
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
await c.send("Network.setCacheDisabled", { cacheDisabled: true });
await c.send("Page.navigate", { url: APP + "/index.html?v=" + Date.now() });
await c.waitFor(`document.readyState === 'complete'`, 20000);
await Bun.sleep(3000);

const ruta = join(import.meta.dir, "..", "pruebas", "propuesta-trail-laguna.docx");
const b64 = Buffer.from(await Bun.file(ruta).arrayBuffer()).toString("base64");

// 1) Subir el archivo por el input real de la pagina (como lo hace el usuario).
const subido = await c.eval(`(async () => {
  const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), function(ch){ return ch.charCodeAt(0); });
  const f = new File([bin], 'propuesta-trail-laguna.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const input = document.getElementById('input-archivo');
  const dt = new DataTransfer();
  dt.items.add(f);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'subido';
})()`);
await Bun.sleep(4000);
const editorAbierto = await c.eval(`!document.getElementById('editor').hasAttribute('hidden')`);
log("al subir el archivo se abre el editor", editorAbierto === true);

// 2) Guardar con el boton del formulario (requestSubmit, como el usuario).
await c.eval(`document.getElementById('form-propuesta').requestSubmit()`);
await c.waitFor(`document.getElementById('editor').hasAttribute('hidden')`, 15000);
await Bun.sleep(2500);

// 3) La propuesta guardada debe tener el documento completo.
const guardada = await c.eval(`(async () => {
  var ls = await window.TCT_API.propuestas(new URLSearchParams());
  var p = ls.find(function(x){ return x.contacto === 'Laura Mendoza Restrepo'; });
  if (!p) return JSON.stringify({ error: 'no encontrada' });
  var det = await window.TCT_API.obtener(p.id);
  return JSON.stringify({ id: p.id, htmlLen: (det.documento_html || '').length, parrafos: ((det.documento_html||'').match(/<p>/g)||[]).length });
})()`);
const g: any = (() => { try { return JSON.parse(String(guardada)); } catch { return {}; } })();
log("la propuesta guardada desde el formulario trae el documento", g.htmlLen > 200, "htmlLen=" + g.htmlLen);

// 4) Abrir el detalle desde la lista y comprobar que se ve.
await c.eval(`document.getElementById('btn-refrescar').click()`);
await Bun.sleep(2500);
await c.eval(`(function(){ var filas=document.querySelectorAll('#lista-propuestas .result'); for (var i=0;i<filas.length;i++){ if (filas[i].textContent.indexOf('Laura Mendoza')>=0){ filas[i].click(); return; } } })()`);
await c.waitFor(`!document.getElementById('detalle').hasAttribute('hidden')`, 12000);
await Bun.sleep(1200);
const v = await c.eval(`JSON.stringify({ wrap: !document.getElementById('detalle-doc-wrap').hasAttribute('hidden'), chars: document.getElementById('detalle-doc').textContent.trim().length })`);
const vv: any = (() => { try { return JSON.parse(String(v)); } catch { return {}; } })();
log("el detalle muestra la propuesta completa", vv.wrap === true && vv.chars > 100, "chars=" + vv.chars);
await c.eval(`document.getElementById('detalle-cerrar').click()`);
await Bun.sleep(300);

// 5) Limpieza.
await c.eval(`(async () => { var ls = await window.TCT_API.propuestas(new URLSearchParams()); var p = ls.find(function(x){ return x.contacto === 'Laura Mendoza Restrepo'; }); if (p) await window.TCT_API.eliminar(p.id); })()`);
const limpio = await c.eval(`(async () => { var ls = await window.TCT_API.propuestas(new URLSearchParams()); return ls.filter(function(x){ return x.contacto === 'Laura Mendoza Restrepo'; }).length; })()`);
log("propuesta de prueba borrada", Number(limpio) === 0, "quedan=" + limpio);

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
