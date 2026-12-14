# Plan de pruebas: ciclo de vida de imágenes y detección de derrames

## 1. Riesgos y priorización

Criterio cualitativo (impacto en la operación y facilidad de que el fallo pase inadvertido). **P0:** se pierde un derrame o se informa uno falso. **P1:** resultado o trazabilidad incorrectos, pero detectables. **P2:** dificulta consultar.

| Riesgo | Consecuencia | Prio |
|---|---|---|
| Imagen válida rechazada, mal asociada, marcada como duplicada por error o que no sale del buffer | Nunca se analiza: derrame no visto | P0 |
| Regla de elegibilidad de derrames mal aplicada; bounding box inválido o mal dibujado | Falso negativo/positivo; el operador mira otra zona | P0 |
| IA sin respuesta o con ERROR sin quedar visible | Pendiente silencioso | P0 |
| Duplicado real reprocesado; transiciones inválidas; reenvío de resultados | Detecciones repetidas, historial inconsistente | P1 |
| Filtros, paginación o dashboard incorrectos | El operador no encuentra la imagen | P2 |

## 2. Matriz de casos

**Capas:** *API* para validaciones con respuesta inmediata; *integración* (API + historial + buffer + cola de IA) para efectos asíncronos; *UI* solo para lo que el operador ve. El historial por API equivale a la consulta en base de datos.

| Flujo / prio | Automatizado | Pendiente de automatizar | Capa y motivo |
|---|---|---|---|
| Ingesta (P0/P1) | Extensiones válidas; ignorados (.srt, .mp4, .dat, processed/); key ausente o inválida; eventName no soportado. `TC-ING-*`, contratos | Los 3 eventName válidos; ignorado o rechazado no crea imagen | API: respuesta síncrona, rápida y aislada |
| Metadatos y duplicados (P0) | Falta fecha, latitud o longitud: FAILED; duplicado con prevención activa e inactiva. `TC-ASSOC-001`, `TC-DUP-*` | Cambiar de a un atributo (dron, cámara, fecha, posición): no es duplicado; mismo contenido con otro nombre: sí | Integración: se decide de forma asíncrona y se ve en el historial |
| Waypoint (P0) | Dentro y fuera de 1 m; sin geodata; ruta inactiva; lejos. `TC-ASSOC-*` | Borde de 1 m (con tolerancia documentada); dos waypoints candidatos (el más cercano no válido) | Integración: estado final y waypointId |
| Buffer (P0) | Agrupa por dron; separa drones; ventana deslizante; tags. `TC-BATCH-*` | Imagen posterior al despacho abre otro batch; FAILED, DUPLICATE y UNASSOCIATED nunca llegan a la IA | Integración: batches y cola de IA |
| Elegibilidad de derrames (P0) | pad, bes, pcp detectan; AIB, overview, powerline, térmica y zoom 1 no. `TC-DT-*` | Zoom 3 (se exige exactamente 2). En cada negativo, nombre con `spill` y una sola condición incumplida | Integración: depende de ruta, tags y metadatos |
| Resultado de IA (P0/P1) | QUEUED sin respuesta; ERROR terminal; bbox inválido y en límites; files vacío; rechazos por archivo. `TC-AI-*` | 404 y 409 explícitos; lote mixto (updated y rejected); reenvío sobre PROCESSED sin duplicar detecciones (supuesto); ERROR sobre PROCESSED | API: permite forzar secuencias que el simulador no genera solo |
| Flujo completo (P0) | Evento, estados, batch, mensaje, PROCESSED y detección. `TC-FLOW-001` | Secuencia exacta del historial en cada camino terminal; detección en VALIDATION_REQUIRED con tipo OIL_SPILL_TERRAIN | Integración: valida las uniones entre etapas |
| Consultas (P2) | Historial, detecciones, filtros, límites; 400 y 404. `TC-QUERY-*`, `TC-API-IMAGE-*`, `TC-CONTRACT-*` | Orden y paginación; filtros waypointId y droneSerial; batch inexistente | API: contrato sin depender de la pantalla |
| Dashboard (P0/P2) | Carga desde UI → PROCESSED → detección visible, historial y bbox (`TC-UI-FLOW-001`); filtros y casos sin detección (`TC-UI-*`). | Posición y tamaño del bbox escalados contra las dimensiones originales, también con otro viewport | UI: la API correcta no garantiza un dibujo correcto |

## 3. Mocks, datos y aislamiento

**No se mockean** ingesta, buffer, historial ni consultas: son el objeto de la prueba. **Se usa la IA simulada**, determinista por nombre (`spill`, `error`, `silent`), y `POST /api/ai/results` para casos dirigidos. El simulador ya reemplaza lambda, almacenamiento e IA reales: no valida permisos, colas ni integración productiva.

**Datos:** `fixtures/routes.json`, `waypoints.json` y `s3-events/`, con variantes de un solo atributo. Se necesitan waypoints válidos (pad, bes, pcp), no elegibles, sin geodata y de ruta inactiva; dos drones; metadatos incompletos; bbox válidos e inválidos. Fecha o posición distintas evitan duplicados accidentales.

**Aislamiento:** `POST /__test/reset` antes de cada prueba; TTL y demoras con `PUT /__test/config`; sin ejecución paralela, porque el estado del simulador es compartido. Las esperas consultan el estado hasta una condición, sin `cy.wait` fijo. En los negativos se espera el estado terminal antes de afirmar que no hay detecciones.

## 4. Fuera de alcance

- Base de datos y almacenamiento reales, durabilidad y recuperación tras reinicio: el entorno no los expone.
- Precisión del modelo de IA, seguridad y autorización.
- Resolución alternativa por vuelo o tipo de inspección (excluida por la consigna).
- Confirmación o descarte de detecciones por el operador: no hay endpoint documentado.
- Pruebas de carga: requieren antes objetivos acordados.

## 5. Volumen: 8.000 imágenes por día

El promedio es ~5,6 por minuto, pero concentradas en 6 horas de vuelo serían ~22 (cifra ilustrativa). La suite funcional no demuestra capacidad. Riesgos a evaluar:

- **Buffer sin despacho:** si un dron envía imágenes con intervalos menores a 2 s, la ventana se reinicia siempre. Acordar un tamaño o una espera máxima.
- **Batches grandes:** límite de tamaño del mensaje a la IA y fallos parciales.
- **Acumulación:** imágenes que quedan en QUEUED, sin reintento ni alerta definidos.
- **Consulta:** tiempos del listado y del dashboard con miles de registros (`limit` máximo 100).

Antes de medir: acordar picos, latencias y umbrales; luego probar carga sostenida y ráfagas, observando colas, pérdidas y tiempo hasta el estado final.
