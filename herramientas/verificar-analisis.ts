/**
 * Pruebas del analizador de texto (sin navegador ni Firestore).
 * Cubre casos reales de las propuestas de TCT que antes fallaban.
 *
 *   bun herramientas/verificar-analisis.ts
 */
import { analizarPropuesta, parseMonto } from "../app/assets/tct-analisis.js";

let fallos = 0;
function log(nombre: string, ok: boolean, detalle = "") {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}${detalle ? " · " + detalle : ""}`);
  if (!ok) fallos++;
}

// ---------- Montos ----------
log("parseMonto con apostrofo tipografico", parseMonto("$ 5\u2019200.000") === 5200000);
log("parseMonto con punto final de frase", parseMonto("5'200.000.") === 5200000);

// ---------- Costo en una frase (sin tabla) ----------
const textoCostoFrase = [
  "Tunja, 20 de noviembre de 2026",
  "Se\u00f1ora",
  "MAYERLY CUARTAS",
  "Bucaramanga",
  "Cordial saludo.",
  "Conocedores de la necesidad de contar con un cronometraje para su evento de MTB,  a disputarse el 28 de febrero 2027 en Bucaramanga, se envia la siguiente propuesta, que incluye:",
  "COSTOS ",
  "Utilizando chips retornables, el costo neto del servicio de cronometraje para 200 participantes (o menos) es de $ 5\u2019200.000.  Hay que preveer un mecanismo para recoger los chips. Si se necesitan chips adicionales, estos se cobraran a $6.000 cada uno.",
  "Si se necesitan puntos de control electronico, cada punto tiene un costo adicional de $500.000.",
  "FORMA DE PAGO",
  "El 70% como anticipo, y el restante 30% al finalizar el evento.",
].join("\n");
const a: any = analizarPropuesta(textoCostoFrase, "test");
log("costo en frase = 5.200.000 (no el precio por chip/punto)", a.costo === 5200000, "costo=" + a.costo);
log("anticipo = 70% del costo", a.anticipo === 3640000, "anticipo=" + a.anticipo);
log("contacto reconoce 'Se\u00f1ora'", a.contacto === "MAYERLY CUARTAS", "contacto=" + a.contacto);
log("ciudad = Bucaramanga (no el origen de la carta)", a.ciudad === "Bucaramanga", "ciudad=" + a.ciudad);
log("deporte = MTB Ciclismo", a.deporte === "MTB Ciclismo", "deporte=" + a.deporte);
log("chip = Retornable", a.chip === "Retornable", "chip=" + a.chip);
log("participantes = 200", a.participantes === 200, "participantes=" + a.participantes);

// ---------- Costo en tabla de texto (con tabuladores) ----------
const textoTabla = [
  "Se\u00f1or",
  "JUAN PEREZ",
  "Sopo",
  "Participantes\tHasta 500\tHasta 800",
  "Cronometrada\t$ 9'800.000\t$ 10'500.000",
].join("\n");
const b: any = analizarPropuesta(textoTabla, "test");
log("costo desde tabla de texto = 9.800.000", b.costo === 9800000, "costo=" + b.costo);

// ---------- Tipos de deporte (lista oficial de TCT) ----------
const deportes: [string, string][] = [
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
for (const [texto, esperado] of deportes) {
  const r: any = analizarPropuesta(texto, "test");
  log(`deporte "${esperado}"`, r.deporte === esperado, "texto=" + texto + " -> " + r.deporte);
}

console.log(`\n=== ${fallos === 0 ? "Todo correcto" : fallos + " fallos"} ===`);
process.exit(fallos ? 1 : 0);
