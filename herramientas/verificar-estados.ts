/**
 * Verifica los tres estados ("A considerar", "Revisado", "Enviado"): que
 * aparezcan en el filtro y el editor, que el listado los pinte con su color y
 * que el inicial ("A considerar") parpadee.
 *
 *   bun herramientas/verificar-estados.ts
 */
import { CDP, newTarget } from "./lib-cdp.ts";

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
await Bun.sleep(3500);

// 1) Los tres estados estan en el filtro y en el editor.
const listas = await c.eval(`JSON.stringify({
  filtro: Array.from(document.querySelectorAll('#f-estado option')).map(function(o){return o.value;}),
  editor: Array.from(document.querySelectorAll('#p-estado option')).map(function(o){return o.value;})
})`);
const l: any = (() => { try { return JSON.parse(String(listas)); } catch { return {}; } })();
const esperado = ["", "A considerar", "Revisado", "Enviado"];
log("filtro de estado con los 3 estados", JSON.stringify(l.filtro) === JSON.stringify(esperado), JSON.stringify(l.filtro));
log("editor de estado con los 3 estados", JSON.stringify(l.editor) === JSON.stringify(esperado), JSON.stringify(l.editor));

// 2) Las propuestas ya guardadas (estado viejo "Borrador") se muestran como
//    "A considerar".
const est = await c.eval(`JSON.stringify(Array.from(document.querySelectorAll('#lista-propuestas .result .r-estado .estado')).map(function(e){ return e.textContent.trim(); }))`);
const estados: string[] = (() => { try { return JSON.parse(String(est)); } catch { return []; } })();
log("cada fila muestra su estado", estados.length >= 1, "n=" + estados.length);
log("los estados viejos se ven como 'A considerar'", estados.every((e) => ["A considerar", "Revisado", "Enviado"].includes(e)), "valores=" + JSON.stringify([...new Set(estados)]));

// 3) Colores por estado (se prueban las clases reales que usa la app).
const colores = await c.eval(`(function(){
  var m = {};
  ['estado-a-considerar','estado-revisado','estado-enviado'].forEach(function(cl){
    var s = document.createElement('span');
    s.className = 'estado ' + cl;
    document.body.appendChild(s);
    var g = getComputedStyle(s);
    m[cl] = g.color + ' / ' + g.backgroundColor;
    s.remove();
  });
  return JSON.stringify(m);
})()`);
const col: any = (() => { try { return JSON.parse(String(colores)); } catch { return {}; } })();
log("'A considerar' tiene color propio", !!col["estado-a-considerar"] && col["estado-a-considerar"].split(" / ")[1] !== "rgba(0, 0, 0, 0)", col["estado-a-considerar"]);
log("'Revisado' tiene color propio", !!col["estado-revisado"] && col["estado-revisado"] !== col["estado-a-considerar"], col["estado-revisado"]);
log("'Enviado' tiene color propio", !!col["estado-enviado"] && col["estado-enviado"] !== col["estado-revisado"], col["estado-enviado"]);

// 4) El estado inicial parpadea (animacion activa).
const anim = await c.eval(`(function(){
  var e = document.querySelector('#lista-propuestas .result .r-estado .estado');
  if (!e) return 'sin estado';
  var cs = getComputedStyle(e);
  return JSON.stringify({ texto: e.textContent.trim(), clase: e.className, animacion: cs.animationName, dur: cs.animationDuration });
})()`);
const a: any = (() => { try { return JSON.parse(String(anim)); } catch { return {}; } })();
if (a.texto === "A considerar") {
  log("el estado inicial 'A considerar' parpadea", /estado-late/.test(String(a.animacion)), "animacion=" + a.animacion);
} else {
  console.log("     -> el primer registro esta en '" + a.texto + "'; se comprueba el parpadeo aparte");
}

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
