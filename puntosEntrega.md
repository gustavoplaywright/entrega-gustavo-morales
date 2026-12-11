# Puntos de entrega

Evaluación del proyecto contra la sección **“4. Qué tenés que entregar”** de la consigna compartida. Este archivo registra el estado actual y las tareas pendientes para poder revisarlas por separado.

> **Alcance de esta actualización:** se editaron únicamente documentos para alinearlos con la cobertura actual. No se modificaron código, configuración, dependencias ni lockfile. La consigna exige los documentos de A a E; F es opcional.

## Resumen ejecutivo

- Los cinco entregables obligatorios existen: plan, supuestos, decisiones/uso de IA, automatización Cypress y hallazgos.
- La cobertura automatizada actual cubre los puntos mínimos de API, integración y UI. En particular, `TC-UI-002` ya comprueba desde el dashboard la secuencia del historial, la detección y el bounding box.
- Se alinearon el plan, los supuestos y las decisiones con la estructura actual de Cypress; quedan pendientes la verificación final del reporte y algunos ajustes de claridad en las respuestas abiertas.
- El reporte HTML de `reports/cypress/index.html` corresponde a una ejecución anterior a la última actualización de `TC-UI-002`; hay que regenerarlo antes de entregar.
- Se encontraron 10 capturas en `assets/evidencia`. Las evidencias de [HALLAZGOS.md](./docs/HALLAZGOS.md) apuntan a esa carpeta.
- La prueba de volumen/concurrencia y la publicación automática del reporte no están implementadas. La consigna las deja como fuera de alcance o extras, y el plan lo declara.

## Estado por entregable

### A. Plan de pruebas — matriz sincronizada; falta confirmar la extensión

Archivo: [PLAN_DE_PRUEBAS.md](./docs/PLAN_DE_PRUEBAS.md)

**Ya cubre:** priorización de riesgos, matriz por capa, mocks y datos de prueba, fuera de alcance y análisis del volumen de 8.000 imágenes por día. También declara que el promedio diario no demuestra capacidad ante ráfagas.

**Pendiente:**

1. La matriz ya marca como automatizada la verificación UI del historial, detección y bounding box en [TC-UI-002](./cypress/e2e/web.cy.ts).
2. La consigna limita este documento a dos páginas. No se verificó el documento renderizado/imprimible para confirmar la extensión.

**Pedido opcional listo para copiar:**

> Verifica si `docs/PLAN_DE_PRUEBAS.md` entra en el máximo de dos páginas al renderizarlo. Si no entra, condensa solo el texto, sin eliminar criterios de riesgo, capas, mocks, fuera de alcance ni la advertencia de que no se probó carga real. No modifiques código.

### B. Supuestos y preguntas — referencias y cobertura sincronizadas

Archivo: [SUPUESTOS_Y_PREGUNTAS.md](./docs/SUPUESTOS_Y_PREGUNTAS.md)

**Ya cubre:** volumen, buffer, contenido de subida, waypoint, duplicidad, validaciones ambiguas, IA, persistencia e interfaz. La estructura incluye supuesto, riesgo, reflejo en pruebas y pregunta.

**Actualizado en esta revisión:**

1. Las referencias ahora apuntan a `cypress/e2e/*.cy.ts` y `docs/HALLAZGOS.md`.
2. S11 refleja que `TC-UI-002` verifica el detalle, historial y bounding box; la paginación UI queda sin cubrir.
3. S12 ya no afirma que existan pruebas automatizadas de omisión de campos o rango de `confidence`; los deja como pregunta pendiente.

No requiere una acción adicional salvo que se decida agregar cobertura nueva para S12.

### C. Decisiones y uso de IA — referencias sincronizadas; respuestas abiertas por pulir

Archivo: [DECISIONES.md](./docs/DECISIONES.md)

**Ya cubre:** decisiones de estrategia, alternativas descartadas, qué haría con un día más, herramientas de IA usadas y una respuesta sobre tres riesgos de producción y su monitoreo.

**Pendiente:**

1. La estrategia ya describe limpieza por hooks, ejecución local sin `--parallel` y polling observable; no quedan referencias a APIs o archivos del framework anterior.
2. Se corrigió el formato de los encabezados de decisiones.
3. La respuesta de “un día más” todavía puede explicar mejor el valor de cada paso y corregir acentos. Imágenes reales aportan realismo, no necesariamente eficiencia.
4. El monitoreo identifica señales, pero puede precisar qué comparar y qué alertaría, sin inventar umbrales que producto/operaciones no definieron.

**Pedido listo para copiar:**

> Edita únicamente `docs/DECISIONES.md`, sin tocar código. Reescribe “Qué haría con un día más” explicando por qué seguiría ese orden: exploración de defectos, mantenibilidad de datos/helpers, concurrencia después de definir escenarios/umbrales y uso de imágenes reales para aumentar realismo. Corrige acentos y aclara qué métricas se monitorearían para los tres riesgos, sin inventar umbrales. Conserva la declaración de uso de IA.

### D. Automatización Cypress + TypeScript — cobertura mínima implementada

Specs actuales:

- [api.cy.ts](./cypress/e2e/api.cy.ts)
- [api-risk.cy.ts](./cypress/e2e/api-risk.cy.ts)
- [api-duplicates.cy.ts](./cypress/e2e/api-duplicates.cy.ts)
- [web.cy.ts](./cypress/e2e/web.cy.ts)
- Helpers: [test-support.ts](./cypress/support/test-support.ts)

**Contraste con el mínimo de la consigna:**

| Requisito | Estado | Evidencia actual |
|---|---|---|
| API: ingesta válida/ inválida, consultas y negativos | Cubierto | Casos `TC-ING-*`, `TC-QUERY-001`, `TC-API-IMAGE-*`, `TC-AI-*`. |
| Historial de estados e integración | Cubierto | `TC-FLOW-001`; además, `TC-UI-002` comprueba el historial mostrado por la UI. |
| Flujo que no llega a IA | Cubierto | Casos de asociación inválida comprueban que no se encole; duplicados comprueban que no se despache la copia. |
| IA: `ERROR`, `QUEUED` y detecciones | Cubierto | `TC-AI-001`, `TC-AI-006`, `TC-DT-*` y `TC-FLOW-001`. |
| UI: imagen con derrame, historial y bounding box | Cubierto | `TC-UI-002`. |
| Filtros y caso sin detección | Cubierto | `TC-UI-001` y `TC-UI-STATUS-*`. |
| Aislamiento y datos controlados | Cubierto en los specs | Reset/configuración por caso y metadatos controlados en los helpers. |
| Esperas sin `cy.wait(<número fijo>)` | Cubierto en los specs revisados | Se espera por respuestas/estados observables; hay polling en helpers para el simulador. |

**Pendiente de validación antes de entregar:** después del último cambio en `TC-UI-002`, se ejecutó esa spec (9/9) y `npm run typecheck`; no se volvió a ejecutar toda la suite. El HTML existente es anterior a ese cambio. Conviene correr la suite completa, el typecheck y generar el reporte actualizado.

**Pedido listo para copiar:**

> No cambies código. Ejecuta `npm run cy:run`, `npm run typecheck` y `npm run cy:report`; confirma los resultados. Si todo pasa, verifica que `reports/cypress/index.html` incluya el título actual de `TC-UI-002` y el resumen de la ejecución nueva. No reutilices como evidencia el reporte anterior.

### E. Hallazgos — existe y tiene evidencia; confirmar cuáles son defectos

Archivo: [HALLAZGOS.md](./docs/HALLAZGOS.md)

**Ya cubre:** pasos de reproducción, esperado/obtenido, prioridad/severidad, origen probable y evidencia. Hay 10 archivos de imagen en `assets/evidencia`, con enlaces relativos desde `docs/`.

**Punto a decidir:** no todos los hallazgos tienen una regla explícita en la consigna que confirme que el comportamiento sea incorrecto. H1–H3 describen problemas operativos reproducibles; H4–H9 dependen en distintos grados de acordar trazabilidad o reglas de validación; H10 ya está marcado provisional. Antes de presentarlos como defectos confirmados, conviene separar “defecto contra requisito” de “comportamiento observado / pregunta para producto”.

**Pedido listo para copiar:**

> Revisa únicamente `docs/HALLAZGOS.md`, sin modificar código ni cambiar lo observado. Para cada H1–H10, indica si contradice un requisito explícito o si es un comportamiento dudoso pendiente de confirmación. Mantén pasos, resultados y capturas; ajusta severidad/prioridad y el lenguaje de “Resultado esperado” cuando dependa de una regla todavía no acordada. No conviertas una hipótesis en un defecto confirmado.

## F. Extras opcionales

### Reporte HTML

Existe el comando `npm run cy:report`; el archivo `reports/cypress/index.html` es autocontenido. Se puede generar un reporte completo o de una spec y luego compartir el HTML. **No se publica automáticamente en una URL para el equipo**: para acceso centralizado habría que adjuntarlo en CI, subirlo al almacenamiento compartido o alojarlo en un sitio interno.

El reporte actual está desactualizado respecto del último cambio en `TC-UI-002`; regenerarlo forma parte de la verificación final indicada en D.

### CI, rendimiento y escalabilidad

- No hay pipeline de CI en el árbol revisado. Es opcional según la consigna.
- No hay prueba de carga/concurrencia. El plan la declara fuera del alcance funcional y explica qué habría que acordar y medir; no es una omisión del mínimo obligatorio.
- No hay validación de base de datos real ni de persistencia tras reinicio; también está documentada como fuera de alcance del simulador.

## Orden sugerido para avanzar

1. Si hace falta, comprobar el límite de dos páginas de `PLAN_DE_PRUEBAS.md`.
2. Pulir las respuestas abiertas y el monitoreo en `DECISIONES.md`.
3. Clasificar hallazgos según requisito confirmado o duda de producto.
4. Ejecutar toda la suite, typecheck y regenerar el reporte HTML.
5. Si el equipo necesita una URL, definir por separado dónde publicar el reporte.

## Estado de validación conocido al preparar este documento

- Última ejecución completa registrada: **47/47** antes de agregar la aserción visual del historial.
- Después de ese cambio: `web.cy.ts` **9/9** y `npm run typecheck` pasaron.
- `reports/cypress/index.html` aún refleja el nombre previo de `TC-UI-002`.

Por lo tanto, la cobertura de prueba está, pero falta una última ejecución completa y la sincronización de los documentos antes de considerar la entrega cerrada.
