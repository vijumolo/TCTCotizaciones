# Cotizaciones TCT

App responsiva para llevar el control de las cotizaciones y propuestas de prestacion
de servicios de cronometrada de TCT (Timers Colombia's Team).

- **Un solo modo:** sitio estatico. El navegador habla directo con **Cloud Firestore**.
  No hay servidor ni API; por eso funciona igual en esta carpeta que en Vercel.
- **Importacion:** se sube la propuesta en **Word (.docx)** o **PDF** y la app extrae
  sola los datos (contacto, evento, ciudad, fechas, deporte, chip, costo, alojamiento,
  anticipo).
- **Listado:** Ref., Contacto, Evento y **Estado**, con un color por estado. El
  estado inicial **A considerar** parpadea para recordar que hay que revisarlo;
  luego pasa a **Revisado** y a **Enviado**. El resto de los datos y la
  **propuesta completa leida** (texto, tablas e imagenes) se ven al abrir cada
  propuesta.
- **Colores:** ceniza, amarillos y lilas brillantes.

## Estructura

```
app/                        la app (HTML, CSS y JS sin frameworks)
  index.html                la pagina
  config.js                 credenciales web de Firebase (proyecto y coleccion)
  assets/
    app.js                  logica de la app (listar, crear, editar, borrar, exportar)
    tct-tienda.js           acceso a Firestore por su API REST (window.TCT_API)
    tct-documentos.js       lee Word/PDF en el navegador (mammoth y pdf.js).
                            Tambien saca las tablas de Excel incrustadas en el .docx.
    tct-analisis.js         extrae los datos del texto (incluye costo escrito en
                            una frase, montos con apostrofos y tablas)
    styles.css              estilos
    fonts/                  tipografias locales
  vendor/                   mammoth y pdf.js (para leer documentos en el navegador)
  vercel.json               configuracion del sitio estatico (viaja con la app)
firestore.rules             permisos de la base
firebase.json               para publicar las reglas con el CLI de Firebase
firestore.rules-sesion      permisos privados (opcional, con inicio de sesion)
ver-app.bat                 abrir la app en este equipo (servidor local de pruebas)
herramientas/
  servidor-local.ts         servidor estatico minimo para probar en el equipo
  verificar.ts              prueba end-to-end contra Firestore (11 comprobaciones)
  verificar-ui.ts           prueba de interfaz con capturas (escritorio y movil)
  validar-reglas.ts         prueba las reglas contra el emulador de Firebase
pruebas/                    documentos de ejemplo para probar la importacion
docs/                       guias
```

## Ver la app en este equipo

Doble clic en **`ver-app.bat`**, o:

```
bun herramientas/servidor-local.ts
```

Luego abre `http://127.0.0.1:8787`. Esto es solo para probar en el equipo; en Vercel
el sitio se sirve solo, sin este paso.

## Publicar en Vercel

Guia paso a paso: **[docs/PUBLICAR-EN-VERCEL.md](docs/PUBLICAR-EN-VERCEL.md)**.

## Permisos de Firestore

Las reglas ya estan escritas; hay que publicarlas una vez:
**[docs/REGLAS-FIRESTORE.md](docs/REGLAS-FIRESTORE.md)**.

- `firestore.rules` — version actual (lectura/escritura sin sesion, validando datos).
- `firestore.rules-sesion` — version **privada**: solo con sesion (ver la guia).

### Volver la app privada (opcional)

La app trae la capa de sesion lista pero **apagada** (`exigirSesion: false`). Para
que solo la propia app vea las cotizaciones, hay 3 pasos (detalle en la guia):

1. Firebase > Authentication > activar **Anonimo**.
2. Publicar `firestore.rules-sesion` en Firestore > Reglas.
3. En `app/config.js`, poner `exigirSesion: true`.

## Probar

Con el servidor local arriba (`ver-app.bat`) y un Chrome con depuracion remota en el
puerto 9222:

```
bun herramientas/verificar.ts        # 11 comprobaciones contra Firestore
bun herramientas/verificar-ui.ts     # interfaz + capturas en herramientas/salida/
bun herramientas/verificar-analisis.ts          # analizador de texto (sin navegador)
bun herramientas/verificar-excel-incrustado.ts  # lee la tabla de Excel dentro del .docx
bun herramientas/verificar-lista-documento.ts   # listado (Ref/Contacto/Evento) y propuesta completa
bun herramientas/verificar-flujo-importacion.ts # importar por la interfaz y guardar con el documento
bun herramientas/verificar-deportes.ts          # lista de deportes del filtro y del editor
bun herramientas/verificar-estados.ts           # estados (A considerar/Revisado/Enviado) y sus colores
```

`verificar.ts` crea una propuesta de prueba y **la borra** al final; no deja datos.

### Validar las reglas sin tocar la base real

`herramientas/validar-reglas.ts` prueba `firestore.rules` y `firestore.rules-sesion`
contra el **emulador** de Firebase (copia desechable). Requiere el emulador corriendo
y apuntarlo a la regla que se prueba; los detalles estan en el encabezado del archivo.

## Formato de fechas y montos

- Fechas en ISO (`YYYY-MM-DD`) en la base; en pantalla se muestran como "5 jun 2027".
- Montos en pesos colombianos, sin simbolo en la base (11740000), con formato en
  pantalla ($ 11.740.000).
