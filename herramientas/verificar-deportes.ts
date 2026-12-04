/**
 * Verifica que "Tipo de deporte" (filtro y editor) ofrezca exactamente la
 * lista oficial de TCT mas "Otro", y que el analizador clasifique bien.
 *
 *   bun herramientas/verificar-deportes.ts
 */
import { analizarPropuesta } from "../app/assets/tct-analisis.js";

const LISTA = ["Trail Running", "Running", "MTB Ciclismo", "Ruta Ciclismo", "CRI", "CRE", "Duatlon", "Triatlon", "Otro"];
const PROHIBIDOS = ["MTB", "C.R.I.", "Road Race", "Ciclismo", "Atletismo", "Duathlon", "Canicross", "Ultra", "Senderismo"];

let fallos = 0;
function log(n: string, ok: boolean, d = "") {
  console.log(`${ok ? "OK  " : "FALLA"} ${n}${d ? " · " + d : ""}`);
  if (!ok) fallos++;
}

// 1) La lista sale de window.TCT_API.plantillas() (fuente unica de filtro y editor).
//    Aqui se revisa el arreglo tal como lo expone la tienda.
const fuente = await Bun.file(new URL("../app/assets/tct-tienda.js", import.meta.url)).text();
const m = fuente.match(/DEPORTES\s*=\s*\[([^\]]*)\]/);
const lista = m ? m[1].split(",").map((s) => s.trim().replace(/^"|"$/g, "")).filter(Boolean) : [];
log("la lista tiene exactamente los 9 deportes oficiales", JSON.stringify(lista) === JSON.stringify(LISTA), "lista=" + JSON.stringify(lista));
for (const p of PROHIBIDOS) {
  log(`no aparece el deporte viejo "${p}"`, !lista.includes(p));
}

// 2) El analizador clasifica textos reales en esa lista.
const casos: [string, string][] = [
  ["evento de Trail Running en Villeta", "Trail Running"],
  ["carrera de Running 10K", "Running"],
  ["prueba de MTB en Sopo", "MTB Ciclismo"],
  ["mountain bike series", "MTB Ciclismo"],
  ["Ciclismo Ruta: media maraton", "Ruta Ciclismo"],
  ["a disputarse la CRI", "CRI"],
  ["contra reloj individual", "CRI"],
  ["CRE por equipos", "CRE"],
  ["contra reloj por equipos", "CRE"],
  ["duatlon de montana", "Duatlon"],
  ["triatlon sprint", "Triatlon"],
];
for (const [texto, esperado] of casos) {
  const r: any = analizarPropuesta(texto, "test");
  log(`clasifica "${esperado}"`, r.deporte === esperado, "texto=" + texto + " -> " + r.deporte);
}

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
