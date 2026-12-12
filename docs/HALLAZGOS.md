# Hallazgos

> Solo si encontraste defectos o comportamientos dudosos. Por cada uno:

## H1. Dashboard: no se puede navegar a imágenes posteriores a las primeras 100

- **Severidad / prioridad (y por qué):** media / media. La UI impide consultar desde el dashboard registros más antiguos cuando el total supera 100. Los datos siguen disponibles por API, por lo que no hay pérdida de información.
- **Pasos para reproducir:**
  1. Abrir `http://localhost:4000` cuando existan más de 100 imágenes.
  2. Revisar el texto de cantidad y las filas de la tabla.
  3. Buscar controles de paginación o una acción para cargar imágenes anteriores.
  4. Consultar `GET /api/images?page=2&limit=100`.
- **Resultado esperado:** la UI permite avanzar a otras páginas o cargar el resto de los resultados, o informa claramente que la lista está limitada y ofrece un mecanismo para verlos.
- **Resultado obtenido:** la UI muestra `Mostrando 100 imágenes` y renderiza 100 filas; no presenta controles de paginación. La API confirma que hay más resultados y que `page=2` devuelve 100 registros sin IDs coincidentes con la primera página.
- **Evidencia (test que lo demuestra):**
  - Reproducción: se cargaron 207 imágenes; la UI renderizó 100 filas y no mostró controles de paginación.
  - `GET /api/images?limit=100`: `total=207`, 100 elementos. `GET /api/images?page=2&limit=100`: 100 elementos, sin IDs coincidentes con la primera página.
  - Captura: [![H1: límite de 100 imágenes sin paginación](../assets/evidencia/h1-dashboard-limit.png)](../assets/evidencia/h1-dashboard-limit.png)
- **Dónde creo que está el origen:** probablemente la UI solicita o renderiza solo la primera página y no implementa navegación. La API sí ofrece `page` y `limit`.

## H2. Dashboard: filas repetidas no permiten identificar de forma única una imagen

- **Severidad / prioridad (y por qué):** baja / baja. No altera los registros ni el procesamiento, pero dificulta que un operador seleccione la imagen correcta cuando hay cargas repetidas con los mismos datos visibles.
- **Pasos para reproducir:**
  1. Abrir `http://localhost:4000` con varias imágenes del mismo nombre y waypoint.
  2. Observar las filas de la tabla que muestran el mismo nombre, waypoint, estado y conteo de detecciones.
  3. Comparar la tabla con `GET /api/images?limit=100`.
- **Resultado esperado:** cada fila muestra al menos un dato que permita distinguir registros con el mismo nombre, por ejemplo el ID, el dron o la fecha de captura.
- **Resultado obtenido:** en la primera página, 99 filas muestran `pad_spill_ui_001.jpg`, `WP-06`, `PROCESSED` y `0` detecciones. La UI no muestra el ID, el número de dron ni la fecha de captura, aunque la API devuelve esos campos.
- **Evidencia (test que lo demuestra):**
  - Reproducción: 99 filas con la misma combinación visible (`pad_spill_ui_001.jpg`, `WP-06`, `PROCESSED`, `0` detecciones); la API devuelve 99 IDs distintos.
  - Las columnas visibles son Archivo, Waypoint, Estado y Detecciones; la tabla no presenta ID, dron ni fecha de captura.
  - Captura: [![H2: filas que no se distinguen en la tabla](../assets/evidencia/h2-filas-identicas.png)](../assets/evidencia/h2-filas-identicas.png)
- **Dónde creo que está el origen:** la tabla no presenta campos de identificación adicionales. El detalle muestra el ID al abrir una fila, pero para encontrar la fila correcta primero hay que distinguirla en la lista.

## H3. Proceso de imágenes: el detalle lanza TypeError cuando el registro desaparece tras un reset

- **Severidad / prioridad (y por qué):** baja / baja en el simulador, porque se reproduce mediante el endpoint de testing. Si un registro pudiera desaparecer durante el uso productivo, la UI debería manejar el 404 sin una excepción no controlada.
- **Pasos para reproducir:**
  1. Ejecutar `POST /__test/reset`.
  2. En `http://localhost:4000`, enviar un evento con `WP-02`, `RGB`, zoom `2`, dron `DRONE-BUG-RESET` y nombre `reset-detail-spill.jpg`.
  3. Esperar que la imagen quede en `PROCESSED` y abrir su fila.
  4. Sin cerrar el detalle ni recargar la página, ejecutar `POST /__test/reset`.
  5. Observar el panel de detalle y la consola.
- **Resultado esperado:** la UI cierra o actualiza el detalle, o informa que la imagen ya no existe; no debe mostrar una excepción JavaScript no controlada.
- **Resultado obtenido:** la tabla pasa a `Mostrando 0 imágenes`, pero el panel conserva los datos de la imagen eliminada. Las consultas de imagen, historial y detecciones responden `404`; la consola registra `TypeError: dets.map is not a function` en `loadDetail`.
- **Evidencia (test que lo demuestra):**
  - Reproducción desde UI: el evento fue aceptado y la imagen `7f733452-040e-4fbe-a3cb-89a2288d99b2` llegó a `PROCESSED` con una detección.
  - El reset respondió HTTP `200` con `{"reset":true}`.
  - Después del reset, respondieron `404`:
    - `GET /api/images/7f733452-040e-4fbe-a3cb-89a2288d99b2`
    - `GET /api/images/7f733452-040e-4fbe-a3cb-89a2288d99b2/status-history`
    - `GET /api/images/7f733452-040e-4fbe-a3cb-89a2288d99b2/detections`
  - Error de página observado: `dets.map is not a function`; el detalle permaneció abierto con `Mostrando 0 imágenes`.
  - Captura: [![H3: detalle obsoleto y error tras el reset](../assets/evidencia/h3-detalle-tras-reset.png)](../assets/evidencia/h3-detalle-tras-reset.png)
- **Dónde creo que está el origen:** la UI conserva la selección del detalle después de que desaparece el registro y usa la respuesta de detecciones sin comprobar el estado HTTP ni validar que sea una lista.

## H4. Ingesta: los archivos ignorados no quedan registrados ni se pueden filtrar

- **Severidad / prioridad (y por qué):** baja / media. No afecta el procesamiento de imágenes admitidas, pero se pierde trazabilidad para identificar qué formatos envían los drones y por qué se ignoran.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. En la UI, enviar `drone-upload-video.mp4`.
  3. Enviar por `POST /api/lambda/events` archivos `telemetry.srt`, `flight.dat` y una clave dentro de `processed/`.
  4. Consultar `GET /api/images?limit=100` y revisar las opciones del filtro de estado en el dashboard.
- **Resultado esperado:** poder consultar y filtrar un registro o resumen de los archivos ignorados, incluyendo el nombre/tipo y el motivo, sin incorporarlos al procesamiento de imágenes.
- **Resultado obtenido:** la API responde `200` con `outcome=ignored` y el motivo (`ignored extension` o `already processed`), pero no conserva registros consultables. La UI muestra `Mostrando 0 imágenes` y no ofrece un filtro para archivos ignorados.
- **Evidencia (test que lo demuestra):**
  - Envío desde la UI de `drone-upload-video.mp4`: `Evento ignored`, `reason=ignored extension`.
  - La API devolvió `ignored` para `telemetry.srt`, `flight.dat` y `processed/already-processed.jpg`; la consulta de imágenes devolvió `total=0`.
  - Los filtros visibles son `QUEUED`, `PROCESSED`, `ERROR`, `FAILED`, `DUPLICATE` y `UNASSOCIATED`; no incluyen archivos ignorados.
  - Captura: [![H4: archivo ignorado sin registro ni filtro](../assets/evidencia/h4-archivos-ignorados-sin-registro.png)](../assets/evidencia/h4-archivos-ignorados-sin-registro.png)
- **Dónde creo que está el origen:** la ingesta devuelve el motivo solo en la respuesta inmediata y no expone un historial o resumen consultable de los archivos ignorados.

## H5. Validación del nombre: permite ingresar `.jpg` sin nombre base

- **Severidad / prioridad (y por qué):** Baja / Media: el registro se procesa, pero no tiene un nombre útil para identificarlo y puede complicar búsquedas, auditoría y soporte.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. En `http://localhost:4000`, seleccionar `WP-02`, ingresar `.jpg` como nombre, `RGB`, zoom `2` y cualquier nombre de dron.
  3. Enviar el evento.
- **Resultado esperado:** la UI rechaza un nombre sin parte base antes de enviar el evento y explica qué formato se requiere.
- **Resultado obtenido:** la UI aceptó el evento y creó una imagen con `fileName=.jpg`, que llegó a `PROCESSED`.
- **Evidencia (test que lo demuestra):**
  - Envío desde la UI aceptado; la API conservó `.jpg` como nombre de archivo y estado `PROCESSED`.
  - Captura: [![H5: nombre compuesto solo por la extensión](../assets/evidencia/h5-nombre-solo-extension.png)](../assets/evidencia/h5-nombre-solo-extension.png)
- **Dónde creo que está el origen:** falta una validación de que el nombre contenga texto antes de la extensión.

## H6. Validación de zoom: permite ingresar valores negativos

- **Severidad / prioridad (y por qué):** Media / Media: un valor físicamente inválido se almacena como dato de captura y puede afectar reglas que dependen del zoom.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. Enviar desde la UI una imagen válida con `WP-02`, nombre `h5-negative-zoom.jpg`, dron `DRONE-BUG-H5-2` y zoom `-1`.
- **Resultado esperado:** la UI o la API rechaza el zoom negativo con un mensaje de validación.
- **Resultado obtenido:** la UI aceptó el evento y la imagen llegó a `PROCESSED` conservando `zoom = -1`.
- **Evidencia (test que lo demuestra):**
  - El formulario mostró zoom `-1`, el evento fue aceptado y la respuesta de la API registró `zoom=-1`.
  - Captura: [![H6: zoom negativo aceptado](../assets/evidencia/h6-zoom-negativo.png)](../assets/evidencia/h6-zoom-negativo.png)
- **Dónde creo que está el origen:** el campo numérico no establece un mínimo y el backend tampoco rechaza el valor negativo.

## H7. Validación de dron: permite ingresar el registro sin número de serie

- **Severidad / prioridad (y por qué):** Media / Alta: el batch se agrupa por número de serie; imágenes sin ese dato podrían quedar sin identidad o agruparse entre sí como si fueran del mismo dron.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. Enviar desde la UI una imagen válida con `WP-02`, nombre `h5-missing-drone.jpg`, zoom `2` y dejar vacío el campo `Dron`.
- **Resultado esperado:** la UI o la API exige un número de serie no vacío antes de aceptar la imagen.
- **Resultado obtenido:** la UI aceptó el evento y la imagen llegó a `PROCESSED` con `droneSerial` vacío.
- **Evidencia (test que lo demuestra):**
  - El campo Dron se dejó vacío; el evento fue aceptado y la API devolvió `droneSerial=""`.
  - Captura: [![H7: número de serie de dron vacío](../assets/evidencia/h7-dron-vacio.png)](../assets/evidencia/h7-dron-vacio.png)
- **Dónde creo que está el origen:** no se valida la obligatoriedad del campo `Dron` en el formulario ni al procesar el evento.

## H8. Validación de zoom: permite omitir el valor

- **Severidad / prioridad (y por qué):** Media / Media: el registro continúa usando un zoom implícito, lo que puede cambiar la elegibilidad de análisis sin que el operador lo advierta.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. Enviar desde la UI una imagen válida con `WP-02`, nombre `h5-missing-zoom.jpg`, dron `DRONE-BUG-H5-4` y dejar vacío el campo `Zoom`.
- **Resultado esperado:** la UI o la API exige el zoom o comunica claramente que el valor se asigna automáticamente.
- **Resultado obtenido:** la UI aceptó el evento y la imagen llegó a `PROCESSED` con `zoom = 0`.
- **Evidencia (test que lo demuestra):**
  - El campo Zoom se dejó vacío; el evento fue aceptado y la API devolvió `zoom=0`.
  - Captura: [![H8: zoom vacío convertido a cero](../assets/evidencia/h8-zoom-vacio.png)](../assets/evidencia/h8-zoom-vacio.png)
- **Dónde creo que está el origen:** el campo no es obligatorio y el valor vacío se convierte en cero al construir los metadatos.

## H9. Validación del nombre: no se observa límite de longitud

- **Severidad / prioridad (y por qué):** Baja / Media: nombres excesivamente largos pueden degradar la legibilidad de la tabla y generar problemas en integraciones, almacenamiento o logs. El requisito no define una longitud máxima.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. Ingresar como nombre 2.048 letras `a` seguidas de `.jpg` (2.052 caracteres en total), completar los demás campos con datos válidos y enviar el evento.
- **Resultado esperado:** una vez definido el máximo permitido, la UI o la API rechaza nombres que lo exceden e indica el límite.
- **Resultado obtenido:** el formulario permitió ingresar 2.052 caracteres; el evento fue aceptado y la API guardó el nombre completo. No se determinó un máximo absoluto.
- **Evidencia (test que lo demuestra):**
  - La API conservó el nombre exacto de 2.052 caracteres y la imagen llegó a `PROCESSED`.
  - Captura: [![H9: nombre de 2.052 caracteres aceptado](../assets/evidencia/h9-nombre-2052-caracteres.png)](../assets/evidencia/h9-nombre-2052-caracteres.png)
- **Dónde creo que está el origen:** el campo no establece `maxlength` y no se observó validación de longitud en la API para este valor.

## H10. Validación del nombre: acepta caracteres especiales

- **Severidad / prioridad (y por qué):** Provisionalmente Baja / Baja. El evento se acepta, pero el requerimiento no define una lista de caracteres prohibidos; confirmar si esto es un defecto depende de la regla de nombres esperada.
- **Pasos para reproducir:**
  1. Ejecutar `POST http://localhost:4000/__test/reset`.
  2. Ingresar el nombre `h5 special !@#$%^&()[]{}+=,;'.jpg`, completar los demás campos con datos válidos y enviar el evento.
- **Resultado esperado:** pendiente de confirmar con producto. Si esos caracteres no están permitidos, la UI o API debería rechazarlos con un mensaje claro.
- **Resultado obtenido:** la UI aceptó el evento, la imagen llegó a `PROCESSED` y la API conservó el nombre con los caracteres especiales.
- **Evidencia (test que lo demuestra):**
  - La API conservó exactamente `h5 special !@#$%^&()[]{}+=,;'.jpg`.
  - Captura: [![H10: nombre con caracteres especiales aceptado](../assets/evidencia/h10-caracteres-especiales.png)](../assets/evidencia/h10-caracteres-especiales.png)
- **Dónde creo que está el origen:** no existe una regla de allowlist de caracteres en el formulario ni en el procesamiento de la clave.

La mayoría de estos casos se desprenden de validaciones manuales y dependen de reglas de producto aún no definidas claramente en el hallazgo. No corresponde convertir una observación en una expectativa automatizada hasta acordar el comportamiento esperado. Sino quedarían tests en rojo fallido hasta tanto no se acuerde  un detalle con un criterio asumido.

## H11. Documentación de API: ejemplos ambiguos para endpoints de lista

- **Severidad / prioridad (y por qué):** baja / baja. Un consumidor puede interpretar que un endpoint de lista devuelve un objeto individual y construir una integración incompatible con el contrato real.
- **Pasos para reproducir:**
  1. Abrir `docs/API.md` en las secciones de detecciones y batches.
  2. Revisar los ejemplos de `GET /api/images/:id/detections`, `GET /api/detections` y `GET /api/buffer/batches`.
  3. Compararlos con las respuestas definidas para esos endpoints de lista en `docs/openapi.yaml`.
- **Resultado esperado:** la documentación diferencia las rutas de colección de las rutas por ID y muestra el tipo de respuesta de cada una de forma inequívoca.
- **Resultado obtenido:** `docs/API.md` describe las detecciones como una lista, pero el ejemplo muestra un objeto; además, comparte un ejemplo de objeto individual entre `GET /api/buffer/batches` y `GET /api/buffer/batches/:id`. La descripción de `docs/openapi.yaml` aclara que las rutas de lista devuelven arreglos en la implementación actual.
- **Evidencia:**
  - En `docs/API.md`, las secciones **Detecciones** y **Buffer por dron** combinan rutas de lista y de recurso individual con ejemplos de objeto.
  - En `docs/openapi.yaml`, la descripción inicial indica que las rutas de detecciones y batches devuelven arreglos.
- **Dónde creo que está el origen:** los ejemplos de colección y de recurso individual se documentaron juntos sin distinguir sus formas de respuesta.

## H12. Criterio de automatización contradictorio con los tests de caracterización

- **Severidad / prioridad (y por qué):** baja / baja. La diferencia entre una prueba que registra el comportamiento actual y una que expresa el comportamiento deseado puede quedar poco clara para quien mantenga la suite.
- **Pasos para reproducir:**
  1. Leer el párrafo final de este documento.
  2. Revisar `TC-HALLAZGO-H5` a `TC-HALLAZGO-H10` en `cypress/e2e/web.cy.ts`.
- **Resultado esperado:** el documento aclara que esos tests caracterizan el comportamiento observado y que sus aserciones no representan reglas de producto acordadas.
- **Resultado obtenido:** el párrafo final indica que no corresponde automatizar observaciones antes de acordar el comportamiento esperado, mientras que los seis casos mencionados ya automatizan la aceptación observada de entradas cuya regla de producto está pendiente.
- **Evidencia:**
  - Los casos `TC-HALLAZGO-H5` a `TC-HALLAZGO-H10` comprueban resultados observados para nombres, zoom y número de serie.
  - El párrafo final de este documento desaconseja convertir observaciones en expectativas automatizadas antes de acordar las reglas.
- **Dónde creo que está el origen:** el cierre del documento no se actualizó para distinguir pruebas de caracterización de pruebas de aceptación son supuestos que se desprenden de apreciación personal con respecto al funcionamiento claro y preciso que debería mantener el flujo.