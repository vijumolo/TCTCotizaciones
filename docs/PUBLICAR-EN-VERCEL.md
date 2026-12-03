# Publicar en Vercel

La app es un **sitio estatico**: Vercel solo sirve la carpeta `app/`. No hay servidor,
no hay funciones, no hay variables de entorno. El navegador del visitante habla
directo con Cloud Firestore.

## Antes de empezar

- El proyecto de Firebase es `cotizacionestct` y sus credenciales web ya estan en
  `app/config.js` (son publicas por diseno; no son un secreto).
- El repositorio Git esta **sin remoto**: hay que crear el repositorio en GitHub y
  enlazarlo. `.gitignore` deja fuera `.secrets/` y los archivos de datos.

## Paso 1: subir el codigo a GitHub

Con la cuenta del propietario:

```
git add -A
git commit -m "Cotizaciones TCT lista para Vercel"
git remote add origin https://github.com/USUARIO/TCTCotizaciones.git
git push -u origin main
```

Revisa antes de empujar que **no** suben cotizaciones de clientes ni credenciales de
servidor (asi esta: `.gitignore` excluye `.secrets/`, `subidas/` y similares).

## Paso 2: conectar en Vercel

1. Entra a https://vercel.com y elige **Add New… > Project**.
2. Importa el repositorio `TCTCotizaciones`.
3. Vercel lee `vercel.json` y publica la carpeta `app/` como sitio estatico.
   - **Framework Preset:** Other.
   - **Root Directory:** la raiz del repo.
   - **Build Command / Output Directory:** se dejan como esten (no hay build).
   - **No** configures variables de entorno.

4. Presiona **Deploy**. En un minuto tendras una URL.

## Paso 3: probar la URL

Abre la URL y comprueba:

1. Se ven las propuestas (lectura de Firestore).
2. Crea una propuesta a mano y guardala (escritura).
3. Sube un `.docx` o un `.pdf` de `pruebas/` y revisa los datos detectados.
4. Exporta el CSV.

Si algo falla, casi siempre son las **reglas de Firestore**: revisa
**[REGLAS-FIRESTORE.md](REGLAS-FIRESTORE.md)**.

## Notas

- Un `.doc` (Word antiguo) **no** se lee en el navegador; hay que subirlo como `.docx`
  o `.pdf`.
- **No** publiques la URL abierta al publico sin el visto bueno del propietario.
- Si mas adelante se quiere la base **privada**, hace falta inicio de sesion en la app
  (ver el final de `REGLAS-FIRESTORE.md`).
