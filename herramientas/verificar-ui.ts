/**
 * Verificacion de la interfaz con clics reales y capturas
 * (escritorio 1440 y movil 390).
 *   bun herramientas/verificar-ui.ts
 */
import { CDP, newTarget } from "./lib-cdp.ts";

const APP = "http://127.0.0.1:8787";
const OUT = new URL("./salida/", import.meta.url).pathname.replace(/^\//, "");
let fallos = 0;
function log(n: string, ok: boolean, d = "") {
  console.log(`${ok ? "OK  " : "FALLA"} ${n}${d ? " · " + d : ""}`);
  if (!ok) fallos++;
}

async function abrir(w: number, h: number) {
  const t = await newTarget(APP);
  const c = await CDP.connect(t.webSocketDebuggerUrl);
  await c.send("Page.enable");
  await c.send("Runtime.enable");
  await c.send("Network.enable");
  await c.send("Network.setCacheDisabled", { cacheDisabled: true });
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600, screenWidth: w, screenHeight: h });
  await c.send("Page.navigate", { url: APP + "/index.html?v=" + Date.now() });
  await c.waitFor(`document.readyState === 'complete'`, 20000);
  await Bun.sleep(3500);
  return c;
}

async function shot(c: CDP, nombre: string) {
  const r = await c.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  if (r.result?.data) {
    await Bun.write(OUT + nombre, Buffer.from(r.result.data, "base64"));
    return true;
  }
  return false;
}

// ---- Escritorio 1440 ----
{
  const c = await abrir(1440, 900);
  const overflow = await c.eval(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`);
  log("escritorio 1440: sin scroll horizontal", overflow === false, "overflowX=" + overflow);
  log("escritorio 1440: captura", await shot(c, "escritorio-1440.png"));
  c.ws.close();
}

// ---- Movil 390 ----
{
  const c = await abrir(390, 844);
  const overflow = await c.eval(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`);
  log("movil 390: sin scroll horizontal", overflow === false, "overflowX=" + overflow);
  const filas = await c.eval(`document.querySelectorAll('#lista-propuestas .result').length`);
  log("movil 390: lista visible", Number(filas) >= 1, "filas=" + filas);
  log("movil 390: captura", await shot(c, "movil-390.png"));
  c.ws.close();
}

// ---- Clics reales: crear a mano, guardar, ver en lista, borrar ----
{
  const c = await abrir(1440, 900);
  // Cuantas propuestas hay antes (dato real de la base, no un numero fijo).
  const antes = Number(await c.eval(`document.querySelectorAll('#lista-propuestas .result').length`));
  // Abrir el editor con el boton real.
  await c.eval(`document.getElementById('btn-nueva').click()`);
  await Bun.sleep(600);
  const abierto = await c.eval(`document.getElementById('editor').hidden === false`);
  log("boton 'Crear a mano' abre el editor", abierto === true);

  // Llenar y guardar con eventos reales.
  await c.eval(`(function(){
    function set(id, v){ var el=document.getElementById(id); el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }
    set('p-contacto','ZZ UI CLIC'); set('p-evento','Evento por clics');
    set('p-costo','2222000'); set('p-anticipo','1000000');
    document.getElementById('form-propuesta').requestSubmit();
  })()`);
  await Bun.sleep(3000);
  const enLista = await c.eval(`Array.from(document.querySelectorAll('#lista-propuestas .result')).some(function(r){return r.textContent.indexOf('ZZ UI CLIC')>=0;})`);
  log("guardar desde el formulario agrega a la lista", enLista === true);
  const pie = Number(await c.eval(`document.getElementById('total-vista').textContent`));
  log("la lista queda con una mas", pie === antes + 1, "antes=" + antes + " despues=" + pie);
  log("escritorio: captura con la nueva propuesta", await shot(c, "escritorio-1440-lista.png"));

  // Limpiar: borrar la de prueba por la capa de datos.
  await c.eval(`(async function(){ var f=await window.TCT_API.propuestas(new URLSearchParams()); var p=f.find(function(x){return x.contacto==='ZZ UI CLIC';}); if(p) await window.TCT_API.eliminar(p.id); })()`);
  await c.eval(`document.getElementById('btn-refrescar').click()`);
  await Bun.sleep(2500);
  const total = Number(await c.eval(`document.getElementById('total-vista').textContent`));
  log("la base vuelve al conteo inicial", total === antes, "total=" + total);
  c.ws.close();
}

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
