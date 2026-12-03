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
| Deporte | MTB |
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

## Aviso

- El `.docx` y el `.pdf` de la laguna son el **mismo documento**: si dan los mismos
  datos, la lectura esta bien.
- El formato `.doc` (Word antiguo) **no** se lee en el navegador; hay que subirlo como
  `.docx` o `.pdf`.
