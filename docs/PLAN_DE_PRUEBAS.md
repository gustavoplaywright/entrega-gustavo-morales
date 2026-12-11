# Plan de pruebas

**Prioridad.** P0: ingesta válida/rechazada y detecciones incorrectas, por su impacto en la pérdida de imágenes y decisiones operativas. P1: asociación, duplicados, batches y transiciones de IA, porque pueden omitir o mezclar procesamiento. P2: consultas y dashboard, que afectan la localización y lectura de resultados. Priorización cualitativa; sin probabilidades ni puntajes formales.

## Matriz de casos

| Casos | Capa / automatización | Propósito |
|---|---|---|
| `TC-ING-*`, `TC-QUERY-*`, `TC-API-IMAGE-*`, `TC-CONTRACT-*` | API — Sí | Validar eventos, consultas, errores y formas seleccionadas de respuesta. |
| `TC-ASSOC-*`, `TC-DUP-*` | API / integración / historial — Sí | Comprobar metadatos, waypoint, ruta, duplicidad, estados y exclusión de imágenes no asociadas del envío a IA. |
| `TC-BATCH-*`, `TC-DT-*`, `TC-AI-*`, `TC-FLOW-001` | Integración / historial vía API — Sí | Verificar agrupación/tags, elegibilidad, mensaje a IA, detecciones, respuestas `ERROR` y permanencia en `QUEUED`. El historial se consulta por API; no se inspeccionan tablas. |
| `TC-UI-001`, `TC-UI-STATUS-*` | UI — Sí | Validar filtros, conteos y resultados con y sin detecciones. |
| `TC-UI-002` | UI — Sí | Revisar en el dashboard el historial, detección y bounding box de una imagen con derrame. |
| Persistencia en base real / recuperación tras reinicio | Base de datos — No | El simulador no permite verificar tablas ni durabilidad real. |

## Mocks, datos y aislamiento

No se mockean los endpoints propios de ingesta, asociación, buffer, historial ni consultas. La IA del simulador se mantiene determinista por nombres de archivo (`spill`, `error`, `silent`); servicios externos fuera del alcance se mockearían para evitar dependencias de red. Se usan claves válidas/inválidas, metadatos completos/ausentes, posiciones asociadas/no asociadas, rutas activas/inactivas, duplicados, modos, zoom y bounding boxes válidos/inválidos. `POST /__test/reset` limpia datos y `PUT /__test/config` controla TTL/demoras. Los specs de flujo limpian antes y después; smoke limpia antes de cada prueba. No se habilita `--parallel` ni se comparten datos entre casos.

## Fuera de alcance y volumen

No se probaron carga/concurrencia, almacenamiento real, base de datos real, recuperación tras reinicio ni precisión de un modelo de IA real; tampoco la resolución alternativa por vuelo. Para 8.000 imágenes/día, el promedio es ~5,6 por minuto y no define ráfagas, concurrencia ni backlog. La suite funcional no demuestra capacidad para ese volumen. Antes de medir rendimiento, acordar picos, latencias y umbrales; luego probar carga sostenida/ráfagas y observar colas, pérdidas, historial y recuperación ante demoras.

## Títulos de los casos automatizados

- TC-DUP-001 [RIESGO ALTO][@risk] marca como DUPLICATE una imagen repetida cuando la prevención está activa
- TC-DUP-002 permite continuar con un duplicado si la prevención está desactivada
- TC-ING-003 [RIESGO ALTO][@risk] rechaza keys con segmentos, misión o extensión inválidos
- TC-ASSOC-001 [RIESGO ALTO][@risk] pasa a FAILED si falta captureDate
- TC-ASSOC-001 [RIESGO ALTO][@risk] pasa a FAILED si falta latitude
- TC-ASSOC-001 [RIESGO ALTO][@risk] pasa a FAILED si falta longitude
- TC-ASSOC-BOUNDARY-IN [RIESGO ALTO][@risk] a menos de un metro del waypoint
- TC-ASSOC-BOUNDARY-OUT [RIESGO ALTO][@risk] a más de un metro del waypoint
- TC-ASSOC-NO-GEODATA [RIESGO ALTO][@risk] cerca de un waypoint sin geodata
- TC-ASSOC-INACTIVE-ROUTE [RIESGO ALTO][@risk] cerca de un waypoint de ruta inactiva
- TC-ASSOC-FAR [RIESGO ALTO][@risk] lejos de cualquier waypoint
- TC-BATCH-001 [RIESGO ALTO][@risk] agrupa imágenes del mismo dron en un batch y despacha sus tags
- TC-BATCH-002 [RIESGO ALTO][@risk] reinicia la ventana deslizante al llegar una imagen del mismo dron
- TC-DT-PAD [RIESGO ALTO][@risk] detecta derrame para PAD
- TC-DT-BES [RIESGO ALTO][@risk] detecta derrame para BES
- TC-DT-PCP [RIESGO ALTO][@risk] detecta derrame para PCP
- TC-DT-AIB [RIESGO ALTO][@risk] no detecta derrame para AIB
- TC-DT-OVERVIEW [RIESGO ALTO][@risk] no detecta derrame para OVERVIEW
- TC-DT-POWERLINE [RIESGO ALTO][@risk] no detecta derrame para POWERLINE
- TC-DT-THERMAL [RIESGO ALTO][@risk] no detecta derrame para THERMAL
- TC-DT-ZOOM-1 [RIESGO ALTO][@risk] no detecta derrame para ZOOM-1
- TC-FLOW-001 [RIESGO ALTO][@risk] completa ingesta, asociación, batch, mensaje IA, historial y bounding box
- TC-AI-001 [RIESGO ALTO][@risk] verifica el batch y mensaje de IA para QUEUED sin respuesta y ERROR
- TC-AI-003 [RIESGO ALTO][@risk] rechaza bounding boxes invertidos, negativos o fuera de dimensiones
- TC-ING-001 acepta las extensiones de imagen permitidas
- TC-ING-002 ignora extensiones excluidas y la carpeta processed
- TC-ING-004 rechaza la key ausente o vacía
- TC-ING-005 rechaza nombres de evento no soportados
- TC-BATCH-003 separa imágenes de distintos drones en batches diferentes
- TC-AI-002 acepta un bounding box en los límites de la imagen original
- TC-AI-004 rechaza files ausente o vacío
- TC-AI-005 devuelve rechazos independientes para IDs, estados y transiciones inválidas
- TC-AI-006 conserva ERROR terminal aunque reciba un resultado COMPLETED posterior
- TC-QUERY-001 consulta historial, detecciones, filtros y límites de imágenes
- TC-API-IMAGE-001 rechaza un ID que no tiene formato UUID
- TC-API-IMAGE-002 devuelve error cuando el UUID no corresponde a una imagen
- responde /health y el dashboard carga
- acepta un evento de subida de los fixtures
- TC-UI-001 filtros del dashboard y distingue imágenes con y sin detecciones
- TC-UI-002 muestra el historial, la detección y su bounding box rojo
- TC-UI-STATUS-TODOS filtra imágenes por estado
- TC-UI-STATUS-QUEUED filtra imágenes por estado
- TC-UI-STATUS-PROCESSED filtra imágenes por estado
- TC-UI-STATUS-ERROR filtra imágenes por estado
- TC-UI-STATUS-FAILED filtra imágenes por estado
- TC-UI-STATUS-DUPLICATE filtra imágenes por estado
- TC-UI-STATUS-UNASSOCIATED filtra imágenes por estado
- TC-CONTRACT-001 cumple AcceptedEvent al aceptar un evento de subida
- TC-CONTRACT-002 cumple ImageList e Image al listar imágenes
- TC-CONTRACT-003 cumple AIResultResponse al procesar un resultado
