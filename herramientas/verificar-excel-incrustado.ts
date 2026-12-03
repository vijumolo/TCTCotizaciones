/**
 * Verifica que la app lea la TABLA DE EXCEL INCRUSTADA en un .docx.
 * Abre la app en un navegador real (Chrome con depuracion remota en 9222),
 * sube el documento de prueba y comprueba los datos, incluida la tabla.
 *
 *   bun herramientas/verificar-excel-incrustado.ts
 *
 * Antes: servidor local arriba (ver-app.bat) y Chrome headless en 9222.
 */
import { CDP, newTarget, BASE } from "./lib-cdp.ts";
import { join } from "node:path";

const APP = "http://127.0.0.1:8787";
let fallos = 0;
function log(nombre: string, ok: boolean, detalle = "") {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}${detalle ? " · " + detalle : ""}`);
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

const ruta = join(import.meta.dir, "..", "pruebas", "propuesta-gran-fondo-excel.docx");
const b64 = Buffer.from(await Bun.file(ruta).arrayBuffer()).toString("base64");

const res = await c.eval(`(async () => {
  const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), function(ch){ return ch.charCodeAt(0); });
  const f = new File([bin], 'propuesta-gran-fondo-excel.docx');
  const r = await window.TCT_API.importar(f, { guardar: false });
  const d = r.detectado;
  return JSON.stringify({
    contacto: d.contacto, evento: d.evento, ciudad: d.ciudad, deporte: d.deporte,
    telefono: d.telefono, fecha_inicio: d.fecha_inicio, alojamiento: d.alojamiento,
    costo: d.costo, anticipo: d.anticipo,
    tabla: (d.tabla_precios || []).map(function(t){ return [t.participantes, t.columna, t.costo]; }),
  });
})()`);
const d: any = (() => { try { return JSON.parse(String(res)); } catch { return {}; } })();

log("lee la tabla de Excel incrustada", Array.isArray(d.tabla) && d.tabla.length >= 3,
  "entradas=" + (d.tabla ? d.tabla.length : 0));
log("tabla: Cronometrada Hasta 800 = 13900000",
  (d.tabla || []).some((x: any[]) => x[0] === "Cronometrada" && /800/.test(x[1]) && x[2] === 13900000));
log("tabla: Cronometrada Hasta 1200 = 15100000",
  (d.tabla || []).some((x: any[]) => x[0] === "Cronometrada" && /1200/.test(x[1]) && x[2] === 15100000));
log("tabla: Chip adicional Hasta 1000 = 9000",
  (d.tabla || []).some((x: any[]) => /chip/i.test(x[0]) && /1000/.test(x[1]) && x[2] === 9000));
log("costo tomado de la tabla (primer valor)", d.costo === 13900000, "costo=" + d.costo);
log("contacto", d.contacto === "CAMILA TORRES RINCON", "contacto=" + d.contacto);
log("evento", /MEDIA MARATON DEL CARIBE/i.test(String(d.evento)), "evento=" + d.evento);
log("ciudad", /Barranquilla/i.test(String(d.ciudad)), "ciudad=" + d.ciudad);
log("fecha inicio", d.fecha_inicio === "2027-04-12", "fecha=" + d.fecha_inicio);
log("anticipo", d.anticipo === 9730000, "anticipo=" + d.anticipo);

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
