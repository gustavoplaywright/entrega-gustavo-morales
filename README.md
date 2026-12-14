# Prueba técnica QA – Ciclo de vida de imágenes y detección de derrames

Gracias por tu interés en el puesto. Esta prueba parte de un escenario real de nuestro producto. Queremos ver **cómo pensás una estrategia de testing para un flujo grande**, cómo la bajás a automatización con **Cypress + TypeScript** y cómo comunicás lo que encontrás.

- **Es un ejercicio asincrónico:** trabajás a tu ritmo y **todo lo que necesitamos saber de tu criterio tiene que estar en tu entrega**. Evaluamos lo que entregues, así que lo que no esté escrito no podemos tenerlo en cuenta.
- **Tiempo estimado:** 3 a 4 horas. No buscamos que cubras todo: preferimos criterio a cantidad.
- **Entrega:** repositorio (público o privado con acceso para nosotros) o `.zip`, dentro de los **5 días corridos** de recibida la prueba.
- Podés usar cualquier ayuda (documentación, IA). Lo único que pedimos es que lo declares (ver sección 4) y que entiendas y puedas justificar cada decisión de tu entrega.

---

## 1. Contexto

Un dron captura aproximadamente **8.000 imágenes por día** durante inspecciones de instalaciones petroleras. Cada imagen debe asociarse a un punto de la ruta de vuelo, ser analizada por servicios de inteligencia artificial y, si corresponde, generar una **detección** (por ejemplo, un derrame en suelo) que un operador revisa en la plataforma, donde se dibuja su **bounding box** sobre la imagen.

## 2. Ciclo de vida de una imagen

![Estados de la imagen](docs/estados.png)

1. **Evento de subida (lambda).** Cuando se sube un archivo, la lambda recibe el evento. Se ignoran los archivos `.srt`, `.mp4` y `.dat` y los de la carpeta `processed/`. La clave debe tener la forma `{missionId}/raw/{nombre}.{jpg|jpeg|png}` y `missionId` debe ser un UUID; si no, se rechaza. Si es válido se crea la imagen en estado `RECEIVED`.
2. **ASSOCIATING.** Se validan los metadatos (fecha de captura y posición). Si faltan, la imagen pasa a `FAILED`. Si la imagen es **duplicada** (mismo dron, cámara, fecha de captura y posición que una recibida antes) y la prevención de duplicados está activa, pasa a `DUPLICATE`; si está desactivada, continúa.
3. **WAYPOINT_CHECK.** Se busca el waypoint más cercano a la posición de la imagen. Hay match solo si cumple **las tres** condiciones: está a **1 metro o menos**, **tiene geodata asociada** y **pertenece a una ruta activa**. Si hay match: `WAYPOINT_MATCHED`. Si no, `UNASSOCIATED` (la resolución alternativa por vuelo o por tipo de inspección queda **fuera del alcance** de esta prueba).
4. **Buffer por dron.** Las imágenes con waypoint se agrupan en un **batch por número de serie del dron**. Cada imagen nueva del mismo dron **reinicia** la ventana (por defecto 2 s). Al vencer la ventana se despacha **un único mensaje al servicio de IA** con todas las imágenes del batch y cada una pasa a `QUEUED`. Cada archivo del mensaje incluye los **tags del waypoint** (`route_type`, `location_type`, `asset_type_face`, `intention_mode`).
5. **Servicio de IA.** Analiza la ruta a la que pertenece la imagen y los tags de su waypoint, y decide qué servicio la procesa. Devuelve un resultado `COMPLETED` o `ERROR` por imagen:
    - `COMPLETED` → la imagen pasa a **`PROCESSED`**.
    - `ERROR` → la imagen pasa a **`ERROR`**.
    - **`ERROR` es terminal:** un resultado posterior no lo cambia.
    - El resultado solo se acepta si la imagen está en `QUEUED`, `PROCESSED` o `ERROR`.
    - Si la IA no responde, la imagen **permanece en `QUEUED`**.
6. **Detecciones.** Cuando el resultado es `COMPLETED` y trae detecciones, se crean con estado `VALIDATION_REQUIRED` y un **bounding box** (`x_top_left`, `y_top_left`, `x_bottom_right`, `y_bottom_right`, en píxeles de la imagen original). Cada transición de estado de la imagen queda registrada en su historial.

## 3. Servicio de derrames en suelo

Una imagen es procesada por el **servicio de derrames** solo si se cumplen **todas** estas condiciones (se evalúan con la ruta de la imagen y los tags de su waypoint):

| Condición | Valor requerido |
|---|---|
| Tipo de inspección de la ruta | `oilpad` |
| Tag `asset_type_face` del waypoint | `pad`, `bes` o `pcp` |
| Tag `intention_mode` del waypoint | `detail` (captura de detalle) |
| Tipo de imagen | RGB |
| Zoom de la captura | 2 |

Las imágenes que no cumplen estas condiciones **no se procesan por el servicio de derrames** y no generan detecciones de derrame.

## 4. Qué tenés que entregar

Las plantillas de los documentos están en `docs/`. **Los documentos marcados como obligatorios son parte de la prueba: una entrega sin ellos se considera incompleta.**

**A. Plan de pruebas** (`docs/PLAN_DE_PRUEBAS.md`, máx. 2 páginas) — *obligatorio*

- Riesgos y cómo priorizaste.
- Matriz de casos del flujo: qué cubrís y **en qué capa** (UI, API, base de datos/historial, integración) y por qué.
- Qué **mockearías** y qué no, y por qué. Qué datos de prueba necesitás.
- Qué dejás fuera. Consideraciones por el volumen (8.000 imágenes por día).

**B. Supuestos y preguntas** (`docs/SUPUESTOS_Y_PREGUNTAS.md`) — *obligatorio*

Los requerimientos pueden tener puntos ambiguos, incompletos o contradictorios. Por cada uno que detectes: qué dice (o no dice) el requerimiento, **qué decidiste asumir y por qué**, qué riesgo hay si tu supuesto es incorrecto y cómo lo reflejaste en tus tests. Si querés, agregá la pregunta que le harías al equipo de producto.

**C. Decisiones y uso de IA** (`docs/DECISIONES.md`) — *obligatorio*

Tus decisiones de estrategia y de diseño de la suite, qué harías con un día más, **una declaración de uso de IA** (qué le pediste y qué corregiste o descartaste) y tu respuesta a la pregunta abierta de la plantilla.

**D. Automatización en Cypress + TypeScript** (`cypress/e2e/`) — *obligatorio*

Implementá los casos que consideres más valiosos. Como mínimo, cubrí con criterio:

1. **API**: validación del evento, consulta de imágenes, historial de estados, resultado de IA (`POST /api/ai/results`), casos negativos.
2. **Integración del flujo**: evento → estados → batch → mensaje de IA → estado final, incluidos los caminos que **no** llegan a la IA, el caso `ERROR` y el caso que **queda en `QUEUED`**.
3. **UI**: una imagen con derrame se ve en el dashboard con su historial de estados y su **bounding box** correcto; filtros; casos sin detección.

Valoramos: aislamiento entre tests, datos controlados, selectores `data-cy`, helpers reutilizables, tipado, y esperas sin `cy.wait(<número fijo>)`.

**E. Hallazgos** (`docs/HALLAZGOS.md`) — *si encontraste alguno*

Defectos o comportamientos dudosos, con pasos para reproducir, esperado vs. obtenido y severidad justificada.

**F. Extras (opcionales):** pipeline de CI, reportes, contratos con esquemas, estrategia para escalar la suite.

## 5. Entorno provisto

Requisitos: Node 20 o superior.

```bash
npm install
npm start          # simulador en http://localhost:4000 (UI + API)
npm run cy:open    # en otra terminal
```

### Reporte HTML de Cypress

Con el simulador iniciado, ejecutá la suite y generá un reporte HTML autocontenido:

```bash
npm run cy:report
```

El reporte se guarda en `reports/cypress/index.html`. También podés reportar una sola spec:

```bash
npm run cy:report -- --spec "cypress/e2e/api-risk.cy.ts"
```

El HTML incluye el resultado y detalle de los casos ejecutados, incluso si alguno falla. Para compartirlo, enviá ese archivo o publícalo en el espacio compartido del equipo; el comando no lo sube automáticamente a un servidor.

El simulador reúne, de forma simplificada, la lambda, el almacenamiento de imágenes y detecciones, el buffer por dron y el resultado de la IA. **Tratalo como una caja negra:** no modifiques `mock/` ni te bases en su código fuente. Todo tu trabajo va en `cypress/`, `docs/` y la raíz.

### Glosario

Si algún término de negocio no te resulta claro (waypoint, ruta activa, geodata, tags, buffer, bounding box…), mirá `docs/GLOSARIO.md` (anexo A del PDF).

### Datos de referencia

- `fixtures/routes.json` y `fixtures/waypoints.json`: rutas y waypoints con sus tags (también en `GET /api/routes` y `GET /api/waypoints`).
- `fixtures/s3-events/`: **16 eventos de subida de ejemplo** (con derrame, sin derrame, térmica, zoom distinto, waypoint de otro tipo, ruta inactiva, sin geodata, lejos de todo waypoint, metadatos faltantes, error de IA, IA que no responde, duplicado). Podés usarlos, modificarlos o crear los tuyos. Se leen con `cy.fixture('s3-events/<archivo>.json')`.

### Convenciones del simulador de IA
Para tener resultados determinísticos, el simulador decide por el **nombre del archivo**:

| El nombre contiene | Comportamiento |
|---|---|
| `silent` | La IA nunca responde (queda en `QUEUED`) |
| `error` | La IA responde `ERROR` |
| `spill` | Si la imagen califica para derrames, la IA detecta un derrame (bounding box fijo) |

Cualquier otro nombre devuelve `COMPLETED` sin detecciones.

### Endpoints (base `http://localhost:4000`)

> **Contratos detallados** (campos, ejemplos, códigos de respuesta y objetos): [`docs/API.md`](docs/API.md) (anexo B del PDF).

Resumen:

| Método y ruta | Descripción |
|---|---|
| `POST /api/lambda/events` | Evento de subida: `{ bucket, key, eventName, metadata }`. `202` aceptado · `200` ignorado · `422` rechazado · `400` sin `key` |
| `GET /api/images` | Query: `status`, `waypointId`, `droneSerial`, `page`, `limit` (1–100). Respuesta `{ items, total, page, limit }` |
| `GET /api/images/:id` | Imagen (`400` id inválido · `404` inexistente) |
| `GET /api/images/:id/status-history` | Historial de transiciones (equivale a la consulta en base de datos) |
| `GET /api/images/:id/detections` · `GET /api/detections` | Detecciones con bounding box |
| `GET /api/buffer/batches` · `/:id` | Batches por dron: `PENDING` o `DISPATCHED` |
| `POST /api/ai/results` | Simula la respuesta de la IA: `{ files: [{ id, status: "COMPLETED"\|"ERROR", exception?, detections?: [{ typeId, confidence, boundingBox }] }] }` |
| `GET /api/routes` · `GET /api/waypoints` | Datos de referencia |

Hooks de testing (no son parte del producto): `POST /__test/reset`, `GET /__test/ai-queue` (mensajes enviados a la IA), `GET`/`PUT /__test/config` (`batchTtlMs`, `stepMs`, `aiDelayMs`, `preventDuplicateImage`).

Ejemplo de evento (`metadata`): `droneSerial`, `cameraSerial`, `captureDate`, `latitude`, `longitude`, `mode` (`rgb`|`thermal`), `source`, `zoom`, `width`, `height`.

## 6. Cómo evaluamos

Evaluamos **solamente lo que está en tu entrega**, en este orden: **criterio de pruebas** (qué y en qué capa), **supuestos y decisiones documentados**, **calidad de la automatización**, **calidad de los hallazgos** y **comunicación**. La coherencia también cuenta: lo que escribís en los documentos debería verse reflejado en tus tests.

Si necesitáramos aclarar algo de tu entrega, podríamos contactarte.

## 7. Reglas

- Trabajo individual.
- **Si algo es ambiguo, decidí con tu criterio, documentalo como supuesto y seguí.** Valoramos especialmente que lo hagas. Si preferís consultarnos, podés escribir a `{{EMAIL_DE_CONTACTO}}`, pero no es necesario y no suma ni resta por sí mismo.
- No compartas el enunciado ni el entorno públicamente.
- Antes de entregar, revisá que estén los documentos obligatorios y que `npm run cy:run` corra desde cero.

¡Éxitos!

## Integración continua

GitHub Actions ejecuta el typecheck y Cypress en cada push y pull request. El workflow instala dependencias con `npm ci`, inicia el simulador y espera a que responda `/health`; también comprueba que estén los documentos obligatorios y los specs de Cypress.

Si Cypress falla, el workflow guarda el log y solicita un análisis a Gemini para que evalúe el fallo y proponga siguientes pasos. 

### Guía paso a paso para ejecutar las pruebas

1. **Prepará el entorno.** Instalá [Node.js](https://nodejs.org/) versión 20 o superior, que incluye npm. Abrí una terminal en la carpeta raíz del proyecto y comprobá las versiones:

   ```bash
   node --version
   npm --version
   ```

2. **Instalá las dependencias** con las versiones del archivo `package-lock.json`. Necesitás conexión a internet para descargarlas:

   ```bash
   npm ci
   ```

   Este comando reemplaza la carpeta `node_modules` si ya existe.

3. **Iniciá el simulador** y dejá esta terminal abierta:

   ```bash
   npm start
   ```

   Comprobá que responda abriendo [http://localhost:4000/health](http://localhost:4000/health) en el navegador; deberías ver `{"status":"ok"}`. El dashboard está en [http://localhost:4000](http://localhost:4000).

4. **Abrí otra terminal** en la misma carpeta del proyecto y verificá los tipos:

   ```bash
   npm run typecheck
   ```

5. **Ejecutá todas las pruebas** en modo automático:

   ```bash
   npm run cy:run
   ```

   El resultado aparece en la terminal, con los casos aprobados y fallidos. Si preferís elegir y observar los casos desde la interfaz de Cypress, usá `npm run cy:open` en lugar de `npm run cy:run`.

Las pruebas reinician el estado del simulador: ejecutalas sin otras suites en paralelo ni datos que necesites conservar. Al terminar, podés detener el simulador con `Ctrl+C` en su terminal.

### Archivos de casos de prueba

Los casos automatizados están en [`cypress/e2e/`](./cypress/e2e/):

- [`smoke.cy.ts`](./cypress/e2e/smoke.cy.ts): disponibilidad del entorno y aceptación de un evento.
- [`api.cy.ts`](./cypress/e2e/api.cy.ts): ingesta, consultas, batches y resultados de IA.
- [`api-risk.cy.ts`](./cypress/e2e/api-risk.cy.ts): asociación, reglas de derrame, buffer y flujo de mayor riesgo.
- [`api-duplicates.cy.ts`](./cypress/e2e/api-duplicates.cy.ts): prevención de duplicados activada y desactivada.
- [`api-contract.cy.ts`](./cypress/e2e/api-contract.cy.ts): campos seleccionados de respuestas de API.
- [`web.cy.ts`](./cypress/e2e/web.cy.ts): dashboard, flujo de derrame desde la UI y reproducción de hallazgos.

La priorización y los escenarios pendientes están en el [plan de pruebas](./docs/PLAN_DE_PRUEBAS.md); los comportamientos observados se describen en [hallazgos](./docs/HALLAZGOS.md).
