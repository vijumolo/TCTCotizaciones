/**
 * Servidor local minimo para ver la app en el equipo (solo para probar).
 * Sirve la carpeta app/ como lo haria Vercel: sin backend, sin /api.
 *
 *   bun herramientas/servidor-local.ts
 *   -> http://127.0.0.1:8787
 */
import { join, extname, normalize } from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";

const PUERTO = Number(process.env.PORT || 8787);
const ROOT = join(import.meta.dir, "..", "app");

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

Bun.serve({
  port: PUERTO,
  hostname: "127.0.0.1",
  fetch(req) {
    const url = new URL(req.url);
    let ruta = decodeURIComponent(url.pathname);
    if (ruta === "/") ruta = "/index.html";
    const completa = normalize(join(ROOT, ruta));
    if (!completa.startsWith(normalize(ROOT)) || !existsSync(completa) || statSync(completa).isDirectory()) {
      return new Response("No encontrado", { status: 404 });
    }
    const ext = extname(completa).toLowerCase();
    return new Response(readFileSync(completa), {
      headers: { "content-type": TIPOS[ext] ?? "application/octet-stream" },
    });
  },
});

console.log(`Cotizaciones TCT en http://127.0.0.1:${PUERTO}`);
