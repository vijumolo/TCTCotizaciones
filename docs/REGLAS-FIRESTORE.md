# Reglas de Firestore (permisos de la base)

Deja `firestore.rules` como permisos de la base. Con eso la coleccion queda
**cerrada a datos validos**: nadie puede meter basura ni romper las propuestas.
**No rompe la app**: funciona igual en el equipo y en Vercel.

## Que hacen y que NO

| | |
|---|---|
| **Si hacen** | Solo se guardan documentos con los campos exactos de una propuesta y con los tipos correctos. Cualquier otra ruta de la base queda cerrada. |
| **No hacen** | No vuelven privada la informacion. La app no tiene inicio de sesion: usa la llave web de Firebase, que es publica. Quien tenga el enlace puede leer y escribir propuestas validas. |
| **Para privado de verdad** | Hace falta inicio de sesion (ver el final de esta guia). |

## Publicarlas (2 minutos, sin instalar nada)

1. Entra a la consola de Firebase del proyecto **cotizacionestct**:
   https://console.firebase.google.com/project/cotizacionestct/firestore/rules
2. Veras el editor de **Reglas**. Borra todo lo que haya.
3. Abre el archivo `firestore.rules` de este proyecto, copia **todo** su contenido y
   pegalo en el editor.
4. Presiona **Publicar**.

## Comprobar que quedaron (sin comandos)

1. Abre la app. Debe cargar las propuestas: eso confirma que **leer** funciona.
2. Crea una propuesta a mano y guardala: confirma que **escribir** funciona.
3. Borrala: confirma que **borrar** funciona.

Si los tres pasos pasan, quedaron bien.

## Si algo falla

| Sintoma | Causa y arreglo |
|---|---|
| "permiso denegado" al guardar | La regla no acepto los datos. Revisa que pegaste el archivo completo y tal cual. |
| La app no carga ninguna propuesta | Se pego una version que exige sesion. Vuelve a pegar `firestore.rules`. |
| Quieres volver a como estaba | Pega `allow read, write: if true;` para la coleccion y publica (no es recomendable). |

## Opcion privada: que solo la app vea las cotizaciones

Hoy la app **no pide inicio de sesion** y usa la llave web de Firebase (publica).
Con `firestore.rules`, cualquiera que tenga el enlace puede leer y escribir
propuestas validas. Para que la base quede **privada**, hay 3 pasos:

1. **Activar el inicio de sesion anonimo.** En la consola de Firebase del proyecto
   `cotizacionestct`: **Authentication > Sign-in method > Anonimo > Habilitar**.
   (Es la sesion mas simple: la app entra sola, sin pedir usuario ni clave.)
2. **Publicar las reglas privadas.** En **Firestore > Reglas**, borra todo, pega
   **todo** el archivo `firestore.rules-sesion` y publica.
3. **Encender la sesion en la app.** En `app/config.js`, cambia
   `exigirSesion: false` por `exigirSesion: true`.

Desde ese momento la app inicia sesion anonima sola y **solo los clientes con
sesion** (o sea, la propia app) pueden ver las cotizaciones. Quien entre a la URL
sin sesion recibe "permiso denegado".

> Si te arrepientes: vuelve a poner `exigirSesion: false` y publica `firestore.rules`
> (la version sin sesion). No se pierde ningun dato.

### Por que el anonimo y no usuario y clave

El anonimo deja la app **privada ante terceros** (se necesita sesion para leer) sin
obligar a nadie a crear cuenta. No distingue **una persona de otra**: es "privado
para quien tenga la app", no "privado por usuario". Si mas adelante quieres que cada
persona tenga su propia cuenta, se cambia el metodo en el paso 1 y la app para que
pida correo y clave.

## Probado antes de entregarlo

Las reglas se probaron contra el **emulador de Firebase** (copia desechable en el
equipo, **no** la base real), por su API REST, con el emulador de Autenticacion
activado para la version con sesion:

- `firestore.rules` — **12/12 en verde**: crear, leer y borrar una propuesta valida
  pasan; se rechazan 8 datos invalidos (campos faltantes, campo inventado, costo con
  texto, costo negativo, contacto vacio, sin ref, ref muy corta, notas enormes) y la
  escritura en otra coleccion.
- `firestore.rules-sesion` — **5/5 en verde**: sin sesion se rechaza crear y leer;
  con sesion anonima se crea y se borra; y aun con sesion se siguen rechazando los
  datos invalidos.

La base real quedo intacta (2 propuestas). El validador reutilizable esta en
`herramientas/validar-reglas.ts` (necesita el emulador corriendo; ver el encabezado
del archivo).
