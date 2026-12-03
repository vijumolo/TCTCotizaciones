# Publicar en Vercel (paso a paso)

La app es un **sitio estatico** que vive en la carpeta `app/`. Vercel solo tiene que
servir esos archivos: **sin servidor, sin funciones, sin variables de entorno**. El
navegador del visitante habla directo con Cloud Firestore.

El repositorio ya esta en GitHub: **vijumolo/TCTCotizaciones** (rama `main`). Solo
falta conectarlo a Vercel.

## Lo que necesitas

- Una cuenta en **https://vercel.com** (puedes entrar con GitHub).
- Que el repositorio `vijumolo/TCTCotizaciones` este en tu cuenta de GitHub (ya esta).

---

## Paso 1: crear el proyecto en Vercel

1. Entra a **https://vercel.com** y inicia sesion. Lo mas rapido: **Continue with GitHub**.
2. En el panel, haz clic en **Add New…** (arriba a la derecha) y luego en **Project**.
3. Si es la primera vez, autoriza a Vercel para ver tus repositorios de GitHub
   (**Install / Configure GitHub App**). Puedes darle acceso solo a `TCTCotizaciones`.
4. En la lista de repositorios, busca **TCTCotizaciones** y haz clic en **Import**.

## Paso 2: configurar (importante: la carpeta `app`)

En la pantalla de configuracion del proyecto:

| Campo | Valor |
|---|---|
| **Project Name** | lo que quieras (por ejemplo `tcotizaciones-tct`) |
| **Framework Preset** | **Other** |
| **Root Directory** | haz clic en **Edit** y elige la carpeta **`app`** |
| **Build and Output Settings** | abre, activa el **Override** del **Build Command** y **dejalo vacio** |
| **Environment Variables** | **ninguna** |

> Por que `Root Directory = app`: la pagina principal (`index.html`) esta dentro de
> `app/`. Si dejas la raiz del repo, Vercel serviria la carpeta equivocada.
> El `vercel.json` (con los encabezados de cache) viaja dentro de `app/`, por eso no
> hay que tocar nada mas.

Haz clic en **Deploy**. En menos de un minuto tendras una URL como
`https://tcotizaciones-tct.vercel.app`.

## Paso 3: probar la URL

Abre la URL y comprueba:

1. Se ven las **2 propuestas** (lectura de Firestore).
2. Crea una propuesta a mano y guardala; luego borrala (escritura).
3. Sube un `.docx` o un `.pdf` de la carpeta `pruebas/` y revisa los datos detectados.
4. Exporta el **CSV**.

Si los cuatro puntos funcionan, la publicacion quedo bien.

---

## Si algo falla

| Sintoma | Causa y arreglo |
|---|---|
| Sale una lista de archivos en texto, o "404 NOT_FOUND" | El **Root Directory** no es `app`, o el Build Command no esta vacio. Revisa el Paso 2 y vuelve a **Deploy**. |
| La pagina abre pero no muestra propuestas | Casi siempre son las **reglas de Firestore**. Revisa **[REGLAS-FIRESTORE.md](REGLAS-FIRESTORE.md)** y que la coleccion sea `propuestas_cronometrada_tct`. |
| "permiso denegado" al guardar | Las reglas rechazaron los datos. Publica tal cual el `firestore.rules` del proyecto. |
| Un `.doc` (Word antiguo) no se lee | Pasa a proposito: en el navegador hay que subirlo como `.docx` o `.pdf`. |

---

## Despues de publicar (recomendado)

1. **Publica las reglas de Firestore** una vez (2 minutos): **[REGLAS-FIRESTORE.md](REGLAS-FIRESTORE.md)**.
2. **Privacidad (opcional):** para que solo la app vea las cotizaciones, sigue la
   seccion "Opcion privada" de esa misma guia.

## Notas

- Cada vez que hagas `git push` a `main`, Vercel **vuelve a publicar sola**.
- **No** compartas la URL abierta al publico sin el visto bueno del propietario.
- El repo es **publico**: si no quieres que el codigo sea visible, cambialo a privado
  en GitHub (Settings > General > Danger Zone > Change visibility). La app funciona igual.
