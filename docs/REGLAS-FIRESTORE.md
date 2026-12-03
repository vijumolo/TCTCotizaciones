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

## Opcion privada (mas adelante)

Si el propietario quiere que **solo gente con sesion** vea las cotizaciones, hace falta:

1. Activar un metodo de inicio de sesion en Firebase (por ejemplo, anonimo o correo).
2. Cambiar la app para que inicie sesion antes de leer o escribir, y estas reglas:

```
match /propuestas_cronometrada_tct/{id} {
  allow read, write: if request.auth != null;
}
```

Sin el cambio en la app, esa regla deja la app sin poder leer ni escribir.
