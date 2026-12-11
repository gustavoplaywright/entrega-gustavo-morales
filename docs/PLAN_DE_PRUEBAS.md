# Plan de pruebas

## 1. Riesgos y prioridades

La prioridad se basa en el impacto operativo:

- **P0 — Ingesta y detecciones:** evitar perder imágenes válidas o presentar detecciones incorrectas. Se valida aceptación/rechazo, resultados y bounding boxes.
- **P1 — Asociación, duplicados, buffer e IA:** errores aquí pueden asignar una imagen a un waypoint incorrecto, mezclar lotes o dejar estados incoherentes.
- **P2 — Consultas y UI:** filtros, conteos y acceso a registros son importantes para la operación, aunque no suelen cambiar el resultado del procesamiento.

La valoración es cualitativa; no se asignaron probabilidades ni puntajes formales.

## 2. Matriz de casos por capa

| Regla / casos | Capa | ¿Automatizado? | Propósito |
|---|---|---|---|
| Ingesta válida, ignorada e inválida (`TC-ING-*`) | API | Sí | Validar key, evento, extensión y creación de registros. |
| Metadatos, waypoint, ruta y distancia (`TC-ASSOC-*`) | API / integración / historial | Sí | Comprobar asociación, estado, historial y que casos no asociados no lleguen a IA. |
| Duplicados y configuración (`TC-DUP-*`) | API / integración | Sí | Verificar prevención activa/desactivada y despacho de la imagen original. |
| Batches, TTL, separación por dron y tags (`TC-BATCH-*`) | API / integración | Sí | Validar agrupación, vencimiento y mensaje enviado a IA. |
| Elegibilidad de detección (`TC-DT-*`) | API / integración | Sí | Comprobar detecciones y casos sin detección según ruta, tags, modo y zoom. |
| Resultado IA, errores, silencio y bounding boxes (`TC-AI-*`) | API / integración | Sí | Validar transiciones, rechazos, `QUEUED`, `ERROR` terminal y coordenadas. |
| Flujo e historial cronológico (`TC-FLOW-001`) | Integración / historial vía API | Sí | Seguir una imagen desde la ingesta hasta la detección; no se consulta directamente la base de datos. |
| Filtros y caso sin detección (`TC-UI-001`, `TC-UI-STATUS-*`) | UI | Sí | Verificar filas, conteos, filtros y una imagen procesada sin detecciones. |
| Detalle con historial, detección y bounding box (`TC-UI-002`) | UI | Sí | Abrir una imagen con derrame desde el dashboard y validar la secuencia de estados y la caja. |
| Consulta, filtros y paginación (`TC-QUERY-001`) | API | Sí | Comprobar filtros, límites y parámetros inválidos. |
| Persistencia en base real y recuperación tras reinicio | Base de datos / integración | No | El simulador no permite validar tablas ni durabilidad tras reinicio. |

## 3. Mocks y datos de prueba

No se mockean los endpoints propios de ingesta, asociación, buffer, historial ni consultas: son parte del flujo bajo prueba. La IA del simulador se mantiene determinista mediante los nombres de archivo previstos (`spill`, `error`, `silent`). Servicios externos no incluidos en el alcance se mockearían para evitar dependencias de red.

Se usan datos sintéticos controlados: claves con UUID, carpeta y extensiones válidas/incorrectas; metadatos completos o ausentes; posiciones asociadas y no asociadas; rutas activas/inactivas; duplicados; modos y zoom; y bounding boxes válidos e inválidos. `POST /__test/reset` limpia el estado y `PUT /__test/config` permite controlar TTL y demoras.

Las suites de flujo limpian el simulador antes y después de cada caso; el smoke lo reinicia antes de cada prueba. La ejecución local no habilita `--parallel`, y los casos no dependen de compartir datos.

## 4. Qué queda fuera

- Pruebas de carga y concurrencia hasta acordar picos, latencias y umbrales.
- Validación humana de detecciones y precisión de un modelo de IA real.
- Resolución alternativa por vuelo si no hay waypoint.
- Persistencia en base real, almacenamiento real de objetos y recuperación tras reinicio.

El flujo puede funcionar con pocos registros en el simulador y aun así fallar bajo carga o con servicios/datos reales.

## 5. Volumen (8.000 imágenes por día)

El promedio equivale a unas 5,6 imágenes por minuto, pero no describe ráfagas, concurrencia ni backlog. La suite funcional no demuestra que el sistema soporte ese volumen.

La prueba de rendimiento debe acordar primero picos y objetivos de latencia; luego medir ingesta, consultas y despacho a IA con carga sostenida y ráfagas. También debe observar colas, imágenes perdidas, crecimiento del historial y recuperación ante demoras del servicio.
