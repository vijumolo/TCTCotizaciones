# Documentos de prueba para la importacion

Tres archivos para probar la lectura de documentos en la app. Se suben desde la
seccion **Subir una propuesta** (arrastrar o "Elegir archivo").

## 1. `propuesta-trail-laguna.docx` (y el mismo en `.pdf`)

Los dos deben dar **exactamente los mismos datos**:

| Campo | Valor esperado |
|---|---|
| Contacto | Laura Mendoza Restrepo |
| Telefono | 310 555 4432 |
| Evento | Trail de la Laguna Azul 2027 |
| Ciudad | Villeta |
| Deporte | Trail Running |
| Chip | No Retornable |
| Fecha inicio | 14 mar 2027 |
| Fecha fin | 15 mar 2027 |
| Costo | $ 18.500.000 |
| Anticipo | $ 7.400.000 |
| Alojamiento | Si |

## 2. `propuesta-mtb-series.docx`

| Campo | Valor esperado |
|---|---|
| Contacto | Julian Ramirez Ortega |
| Evento | Mountain Bike Series Chapter 3 |
| Ciudad | Sopo |
| Deporte | MTB Ciclismo |
| Chip | Retornable |
| Fecha inicio | 5 jun 2027 |
| Fecha fin | 6 jun 2027 |
| Costo | $ 9.800.000 |
| Anticipo | $ 2.450.000 |
| Alojamiento | No |

## Que debe pasar

- Al subir el archivo, se abre el editor con los datos ya puestos y arriba sale el
  recuadro **"Datos detectados del archivo"**.
- Si guardas, la propuesta queda en la lista con su referencia `COT-2026-000X`.
- Si guardas estas pruebas, **borralas luego** para no dejar ruido en la base.

## 3. `propuesta-gran-fondo-excel.docx` (tabla de Excel incrustada)

Esta propuesta lleva la tabla de precios **pegada como hoja de Excel** (objeto
incrustado), no como texto. Es el caso tipico de las propuestas de TCT.

| Campo | Valor esperado |
|---|---|
| Contacto | CAMILA TORRES RINCON |
| Evento | MEDIA MARATON DEL CARIBE |
| Ciudad | Barranquilla |
| Deporte | Ruta Ciclismo |
| Fecha inicio / fin | 12 abr 2027 |
| Costo (de la tabla, primera columna) | $ 13.900.000 |
| Anticipo (70%) | $ 9.730.000 |

Y en el recuadro de detectados debe aparecer la **Tabla de precios**:
`Cronometrada · Hasta 800: $ 13.900.000`, `… · Hasta 1000: $ 14.500.000`,
`… · Hasta 1200: $ 15.100.000`, y el **Valor Chip adicional** (11.000 / 9.000 / 8.000).

> Este archivo se genera con `bun herramientas/generar-propuesta-excel.ts`
> (datos inventados, sin informacion de clientes).

## Aviso

- El `.docx` y el `.pdf` de la laguna son el **mismo documento**: si dan los mismos
  datos, la lectura esta bien.
- El formato `.doc` (Word antiguo) **no** se lee en el navegador; hay que subirlo como
  `.docx` o `.pdf`.
- Una tabla pegada como **Excel incrustado** si se lee: se abre el Excel que va dentro
  del Word y se convierte en tabla de texto.
