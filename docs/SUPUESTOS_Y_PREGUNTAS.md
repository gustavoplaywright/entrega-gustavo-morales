# Supuestos y preguntas sobre los requerimientos

> Uno por cada punto ambiguo, incompleto o contradictorio que detectes. No hace falta que consultes: lo que importa es qué decidís y cómo lo justificás.


## S1. Volumen

- **Qué dice (o no dice) el requerimiento:** se mencionan 8.000 imágenes por día, pero no cómo se distribuyen: uniformemente, por lotes, en ráfagas o en paralelo. Tampoco define latencias ni umbrales de aceptación.
- **Qué asumí y por qué:** tomé el volumen como contexto operativo, no como criterio de la suite funcional; los tests procesan pocos registros y reinician el simulador para mantener resultados repetibles.
- **Riesgo si mi supuesto es incorrecto:** picos o concurrencia pueden saturar la ingesta, acumular backlog, perder eventos o exceder los tiempos esperados.
- **Cómo lo reflejé en los tests (archivo / test):** no se probaron concurrencia ni carga masiva. `TC-BATCH-001/002` en `cypress/e2e/api-risk.cy.ts` prueban agrupación de pocas imágenes, no throughput.
- **Pregunta para el equipo:** ¿Cuál es el pico de imágenes por minuto, la concurrencia máxima y el objetivo de latencia/recuperación?

## S2. Vencimiento del buffer

- **Qué dice (o no dice) el requerimiento:** cada imagen del mismo dron reinicia la ventana por defecto de dos segundos. No define el comportamiento en la frontera exacta del TTL, con solicitudes simultáneas ni ante error de despacho.
- **Qué asumí y por qué:** interpreté “reiniciar” como extender el vencimiento del batch pendiente del mismo serial; un batch ya despachado no se reabre.
- **Riesgo si mi supuesto es incorrecto:** imágenes consecutivas podrían dividirse en distintos mensajes, mezclarse con otro batch o retrasar el despacho.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-BATCH-001/002` en `cypress/e2e/api-risk.cy.ts` prueban compartir batch y extender el vencimiento; `TC-BATCH-003` en `cypress/e2e/api.cy.ts` separa drones. Se usan TTL configurados, no se valida el valor por defecto de dos segundos.
- **Pregunta para el equipo:** ¿Cómo se resuelve una llegada exactamente al vencimiento y qué política de reintento/idempotencia tiene el despacho?

## S3. Evento de subida y contenido real

- **Qué dice (o no dice) el requerimiento:** especifica la clave del evento y sus extensiones, pero no si se valida que el objeto exista, sea legible o contenga una imagen válida.
- **Qué asumí y por qué:** la suite valida el evento y el flujo del simulador; los nombres de archivo activan respuestas deterministas sin depender de almacenamiento externo.
- **Riesgo si mi supuesto es incorrecto:** un objeto inexistente, corrupto o con contenido distinto de su extensión podría avanzar en el flujo.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-ING-001/002` en `cypress/e2e/api.cy.ts` validan extensiones por API. No se cargan bytes ni se verifica un bucket real.
- **Pregunta para el equipo:** ¿La lambda debe comprobar existencia, MIME type, contenido y dimensiones, o eso corresponde a otro componente?

## S4. Límites y desempate de waypoint

- **Qué dice (o no dice) el requerimiento:** el waypoint más cercano debe estar a un metro o menos, tener geodata y pertenecer a una ruta activa. No define empates, coordenadas inválidas ni precisión/sistema de referencia.
- **Qué asumí y por qué:** los casos usan coordenadas del simulador y esperan una asociación determinista cuando hay un único waypoint elegible.
- **Riesgo si mi supuesto es incorrecto:** casos limítrofes o waypoints solapados podrían asociar la imagen con el activo equivocado.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-ASSOC-BOUNDARY-IN/OUT`, `NO-GEODATA`, `INACTIVE-ROUTE` y `FAR` en `cypress/e2e/api-risk.cy.ts` cubren dentro/fuera y condiciones de elegibilidad; no hay un punto exactamente a un metro ni empate.
- **Pregunta para el equipo:** ¿Qué waypoint gana en un empate y qué precisión/tolerancia se aplica al límite?

## S5. Criterio de duplicidad

- **Qué dice (o no dice) el requerimiento:** un duplicado comparte dron, cámara, fecha y posición. No especifica normalización ni tolerancia para fecha/coordenadas, ni los casos de campos ausentes.
- **Qué asumí y por qué:** asumí igualdad de los cuatro valores para considerar duplicado; no inferí tolerancias.
- **Riesgo si mi supuesto es incorrecto:** puede haber falsos duplicados o capturas repetidas que no se detecten.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-DUP-001/002` en `cypress/e2e/api-duplicates.cy.ts` prueban la misma combinación con prevención activa/desactivada. No prueban tolerancias ni que dos imágenes con distinto dron se consideren no duplicadas; `TC-BATCH-003` sí comprueba que distintos drones no compartan batch.
- **Pregunta para el equipo:** ¿Qué normalización o tolerancia se aplica a fecha y coordenadas, y cómo se tratan los seriales ausentes?

## S6. Reglas para el nombre del archivo

- **Qué dice (o no dice) el requerimiento:** la clave termina en `{nombre}.{jpg|jpeg|png}`, pero no define si el nombre puede estar vacío, longitud máxima ni caracteres permitidos.
- **Qué asumí y por qué:** asumí que debe existir un nombre base identificable y que deberían definirse límites y una política de caracteres antes de aceptar entradas arbitrarias.
- **Riesgo si mi supuesto es incorrecto:** nombres vacíos o extremos pueden dificultar auditoría, búsquedas, visualización e integración. Rechazar caracteres legítimos también podría bloquear cargas válidas.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-HALLAZGO-H5`, `TC-HALLAZGO-H9` y `TC-HALLAZGO-H10` en `cypress/e2e/web.cy.ts` caracterizan la aceptación observada de `.jpg`, un nombre de 2.052 caracteres y caracteres especiales. Registran el comportamiento actual; no fijan una política de nombres deseada.
- **Pregunta para el equipo:** ¿Cuál es la longitud máxima y la lista de caracteres permitidos? ¿Se acepta `.jpg` sin nombre base?

## S7. Zoom requerido y rango permitido

- **Qué dice (o no dice) el requerimiento:** para el servicio de derrames se requiere zoom `2`; no indica si zoom es obligatorio para toda imagen ni su rango válido.
- **Qué asumí y por qué:** interpreté zoom distinto de `2` como no elegible para detección de derrame; asumí que valores negativos o ausentes deberían validarse, pero esa regla necesita confirmación.
- **Riesgo si mi supuesto es incorrecto:** aceptar valores inválidos puede producir decisiones incorrectas; exigirlos sin necesidad puede rechazar imágenes que sí podrían procesarse por otros servicios.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-DT-ZOOM-1` en `cypress/e2e/api-risk.cy.ts` comprueba ausencia de detección con zoom `1`. `TC-HALLAZGO-H6` y `TC-HALLAZGO-H8` en `cypress/e2e/web.cy.ts` caracterizan la aceptación de `-1` y el guardado de un campo vacío como `0`; no fijan el rango válido esperado.
- **Pregunta para el equipo:** ¿Zoom es obligatorio y cuál es su rango válido para cada tipo de imagen/servicio?

## S8. Número de serie del dron obligatorio

- **Qué dice (o no dice) el requerimiento:** batches se agrupan por número de serie del dron y los duplicados lo usan como atributo, pero no define qué pasa si falta.
- **Qué asumí y por qué:** asumí que el serial debe ser no vacío para poder separar lotes y atribuir correctamente las imágenes.
- **Riesgo si mi supuesto es incorrecto:** imágenes sin serial pueden quedar sin atribución o agruparse con otras imágenes sin serial.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-BATCH-001/002/003` en `cypress/e2e/api-risk.cy.ts` y `cypress/e2e/api.cy.ts` usan seriales presentes. `TC-HALLAZGO-H7` en `cypress/e2e/web.cy.ts` caracteriza la aceptación del serial vacío; no determina cuál debería ser la política correcta.
- **Pregunta para el equipo:** ¿Se debe rechazar una imagen sin serial, asignarle una identidad alternativa o aislarla en su propio batch?

## S9. Enrutamiento y respuestas del servicio de IA

- **Qué dice (o no dice) el requerimiento:** el servicio depende de la ruta y los tags; cada imagen recibe `COMPLETED` o `ERROR`. No detalla la matriz completa de enrutamiento, resultados parciales ni política de timeout/reintentos.
- **Qué asumí y por qué:** usé las respuestas deterministas del simulador (`spill`, `error`, `silent`) y traté `ERROR` como terminal.
- **Riesgo si mi supuesto es incorrecto:** se podría seleccionar un servicio equivocado, dejar resultados parciales inconsistentes o marcar fallida una imagen recuperable.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-DT-*` y `TC-FLOW-001` comprueban resultados/tags; `TC-AI-001/005/006` prueban silencio, validación y terminalidad. No se prueba una matriz completa con servicios reales ni reintentos.
- **Pregunta para el equipo:** ¿Dónde está la tabla oficial de enrutamiento y cómo se manejan timeouts, reintentos y respuestas parciales?

## S10. Persistencia e historial

- **Qué dice (o no dice) el requerimiento:** cada transición queda en el historial, pero no se define retención, durabilidad ni comportamiento después de reiniciar el servicio.
- **Qué asumí y por qué:** consideré suficiente verificar estados e historial expuestos por API durante una ejecución normal.
- **Riesgo si mi supuesto es incorrecto:** la información podría perderse o desordenarse tras reinicios o concurrencia, debilitando auditoría y diagnóstico.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-FLOW-001` comprueba secuencia y orden cronológico; `TC-ASSOC-001` comprueba `FAILED` en historial. No se accede directamente a tablas ni se prueba recuperación tras reinicio.
- **Pregunta para el equipo:** ¿Cuál es la retención requerida y qué garantía de durabilidad/auditoría se espera?

## S11. Identificación, paginación y detalle en UI

- **Qué dice (o no dice) el requerimiento:** pide consulta operativa, pero no define cómo distinguir filas con datos visibles repetidos, la paginación ni la respuesta del detalle ante un registro eliminado.
- **Qué asumí y por qué:** asumí que la UI debe ayudar a identificar registros, permitir encontrar imágenes antiguas y evitar mostrar datos obsoletos o errores no controlados.
- **Riesgo si mi supuesto es incorrecto:** el operador podría seleccionar una imagen equivocada, no encontrar registros antiguos o ver una excepción cuando desaparece un registro seleccionado.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-UI-001`, `TC-UI-002` y `TC-UI-STATUS-*` en `cypress/e2e/web.cy.ts` cubren flujos normales. `TC-HALLAZGO-H1`, `TC-HALLAZGO-H2` y `TC-HALLAZGO-H3` caracterizan, respectivamente, el límite de 100 filas, las filas no distinguibles y el detalle obsoleto tras un reset; no establecen por sí solos el comportamiento requerido.
- **Pregunta para el equipo:** ¿Qué identificador debe mostrar cada fila y cómo debería reaccionar la UI ante 404 y más de 100 imágenes?

## S-12. Obligatoriedad de los campos de una detección

- **Qué dice el requerimiento:** solo define reglas para boundingBox.
  No indica si typeId, confidence o severity son obligatorios, ni
  el rango de confidence ni los valores posibles de severity.
- **Qué asumí y por qué:** asumo que typeId y boundingBox son
  obligatorios (sin ellos la detección no es útil para el operador),
  que confidence va de 0 a 1 y que severity la asigna el sistema.
- **Riesgo si es incorrecto:** podría aceptar detecciones incompletas
  o rechazar otras válidas.
- **Cómo lo reflejé en tests:** no hay casos automatizados actuales que
  omitan esos campos o prueben confidence fuera de rango. Queda como
  pregunta pendiente; no se afirma que esos escenarios estén cubiertos.
- **Pregunta para producto:** ¿qué campos son obligatorios en una
  detección y cuál es el rango de confidence?

## S13. Registro de archivos ignorados

- **Qué dice (o no dice) el requerimiento:** se observan respuestas `ignored` para extensiones no admitidas y objetos ya procesados, pero no se define si esos eventos deben quedar consultables o filtrables después de la respuesta inicial.
- **Qué asumí y por qué:** asumí que no deben incorporarse al procesamiento de imágenes, pero que conservar un registro o resumen con el archivo y el motivo podría ser necesario para la trazabilidad operativa.
- **Riesgo si mi supuesto es incorrecto:** sin un registro consultable, el equipo podría no identificar qué archivos se ignoran ni diagnosticar el motivo; persistirlos sin necesidad también ampliaría el alcance de almacenamiento.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-HALLAZGO-H4` en `cypress/e2e/web.cy.ts` caracteriza que la API responde `ignored` y que esos archivos no aparecen en la lista de imágenes ni en el filtro. No afirma que deban almacenarse.
- **Pregunta para el equipo:** ¿Se requiere conservar y consultar los archivos ignorados con su tipo y motivo, o es suficiente con la respuesta inmediata de la ingesta?

## S14. Despacho del buffer bajo flujo continuo

- **Qué dice (o no dice) el requerimiento:** cada imagen nueva del mismo dron reinicia la ventana del batch, pero no define un tiempo máximo de espera ni un límite de tamaño que fuerce el despacho.
- **Qué asumí y por qué:** asumí que el batch se despacha únicamente cuando vence la ventana sin nuevas imágenes; no supuse un límite adicional de edad o cantidad.
- **Riesgo si mi supuesto es incorrecto:** si llegan imágenes continuamente, el vencimiento podría postergarse indefinidamente, retrasando el análisis y acumulando imágenes pendientes.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-BATCH-002` en `cypress/e2e/api-risk.cy.ts` verifica que una imagen nueva extiende el vencimiento, pero no prueba un flujo continuo ni un máximo de espera/tamaño.
- **Pregunta para el equipo:** ¿Debe existir una edad o tamaño máximo del batch que fuerce el despacho aunque sigan llegando imágenes?

## S15. Métricas y alertas operativas

- **Qué dice (o no dice) el requerimiento:** describe estados y un volumen diario aproximado, pero no define métricas operativas, ventanas de medición ni umbrales de alerta.
- **Qué asumí y por qué:** traté las métricas y alertas como necesidades de operación por acordar, no como criterios funcionales ya definidos. Como candidatos, las decisiones del proyecto mencionan comparar imágenes recibidas, enviadas a IA y con resultado, además de observar antigüedad de `QUEUED`, batches vencidos y proporciones de `UNASSOCIATED`/`FAILED`.
- **Riesgo si mi supuesto es incorrecto:** sin indicadores y umbrales acordados, pérdidas, demoras o degradaciones de asociación podrían no detectarse a tiempo; alertar con criterios arbitrarios también generaría ruido.
- **Cómo lo reflejé en los tests (archivo / test):** los casos Cypress comprueban estados y respuestas de API, pero no instrumentación, métricas ni alertas de producción.
- **Pregunta para el equipo:** ¿Qué métricas, ventanas y umbrales deben generar alertas para pérdida de imágenes, batches vencidos, demora en `QUEUED` y aumentos de `UNASSOCIATED`/`FAILED`?

## S16. Correspondencia del bounding box con una imagen real

- **Qué dice (o no dice) el requerimiento:** define el bounding box en píxeles de la imagen original y pide mostrarlo sobre la imagen, pero la suite no dispone de una imagen real para validar el alineamiento visual ni precisa cómo tratar recortes, rotaciones o cambios de dimensiones.
- **Qué asumí y por qué:** asumí que las dimensiones de los metadatos corresponden al raster original y que la UI transforma las coordenadas al escalar la vista sin alterar su posición relativa.
- **Riesgo si mi supuesto es incorrecto:** las coordenadas pueden ser válidas numéricamente y aun así señalar una región equivocada al mostrarse sobre una imagen real.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-AI-002/003` en `cypress/e2e/api.cy.ts` y `cypress/e2e/api-risk.cy.ts` validan límites numéricos; `TC-UI-002` en `cypress/e2e/web.cy.ts` verifica la representación del bounding box del simulador, no su alineamiento sobre píxeles de una imagen real.
- **Pregunta para el equipo:** ¿Qué reglas de orientación, recorte y escalado se aplican, y qué imágenes reales representativas se deben usar para comprobar la correspondencia visual?

## S17. Reentrega del mismo evento de ingesta

- **Qué dice (o no dice) el requerimiento:** define cuándo dos capturas se consideran duplicadas por sus metadatos, pero no qué debe ocurrir si la misma notificación de subida o la misma key se entrega más de una vez.
- **Qué asumí y por qué:** traté cada solicitud de ingesta como un evento nuevo; no asumí que la key o un identificador de evento funcione como clave de idempotencia. Esto es distinto de comparar capturas por dron, cámara, fecha y posición.
- **Riesgo si mi supuesto es incorrecto:** una reentrega puede crear registros y procesamiento duplicados; deduplicar sin una identidad definida también podría descartar una carga legítima.
- **Cómo lo reflejé en los tests (archivo / test):** `TC-DUP-001/002` en `cypress/e2e/api-duplicates.cy.ts` envían keys distintas con metadatos de captura iguales; no reenvían la misma notificación o key.
- **Pregunta para el equipo:** ¿La ingesta debe ser idempotente ante la reentrega del mismo evento o key, y qué identificador/versionado permite reconocerla?