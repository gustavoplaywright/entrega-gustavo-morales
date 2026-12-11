# Contratos de API

Base: `http://localhost:4000`. Todas las APIs hablan JSON. `GET /health` responde `200 { "status": "ok" }`.

Esta documentación describe el comportamiento esperado de cada endpoint. Los campos de fecha usan ISO-8601 (UTC).

---

## 1. Lambda de ingesta

### `POST /api/lambda/events`
Simula el evento de subida de un objeto al almacenamiento.

**Body**

| Campo | Tipo | Req. | Descripción |
|---|---|---|---|
| `key` | string | sí | `{missionId}/raw/{nombre}.{jpg\|jpeg\|png}`. `missionId` debe ser UUID |
| `bucket` | string | no | Default `uali-images` |
| `eventName` | string | no | `ObjectCreated:Put` (default), `ObjectCreated:Copy` o `ObjectCreated:CompleteMultipartUpload` |
| `metadata` | objeto | no | Ver tabla siguiente |

**`metadata`**

| Campo | Tipo | Descripción |
|---|---|---|
| `droneSerial` | string | Número de serie del dron (define el batch) |
| `cameraSerial` | string | Número de serie de la cámara |
| `captureDate` | string ISO | Fecha de captura |
| `latitude`, `longitude` | número | Posición de la imagen |
| `mode` | `"rgb"` \| `"thermal"` | Tipo de imagen |
| `source` | `"ZoomCamera"` \| `"WideCamera"` \| `"InfraredCamera"` | Cámara de origen |
| `zoom` | número | Nivel de zoom de la captura |
| `width`, `height` | número | Dimensiones en píxeles (default 4000 × 3000) |

**Respuestas**

| Caso | Respuesta |
|---|---|
| `key` ausente o vacía | `400 { "error": "key is required" }` |
| `eventName` no soportado | `422 { "outcome": "rejected", "reason": "Event name not supported: …" }` |
| Archivo ignorado (`.srt`, `.mp4`, `.dat`, o dentro de `processed/`) | `200 { "outcome": "ignored", "reason": "…" }` |
| Clave inválida (segmentos, misión no UUID, carpeta ≠ `raw`, extensión no soportada) | `422 { "outcome": "rejected", "reason": "Invalid key: …" }` |
| Válido | `202 { "outcome": "accepted", "imageId": "<uuid>" }` |

Una vez aceptado, la imagen se crea en estado `RECEIVED` y continúa el ciclo de vida de forma asincrónica.

**Ejemplo**

```json
{
  "bucket": "uali-images",
  "key": "11111111-1111-4111-8111-111111111111/raw/pad_spill_001.jpg",
  "eventName": "ObjectCreated:Put",
  "metadata": {
    "droneSerial": "DRONE-01",
    "cameraSerial": "CAM-01",
    "captureDate": "2026-12-01T10:01:00Z",
    "latitude": -38.951,
    "longitude": -68.06,
    "mode": "rgb",
    "source": "ZoomCamera",
    "zoom": 2,
    "width": 4000,
    "height": 3000
  }
}
```

---

## 2. Imágenes (lectura)

### Objeto imagen

```json
{
  "id": "95466790-51b0-45bc-95ba-25418d16d240",
  "fileName": "pad_spill_001.jpg",
  "filePath": "11111111-…/raw/pad_spill_001.jpg",
  "bucket": "uali-images",
  "missionId": "11111111-1111-4111-8111-111111111111",
  "status": "PROCESSED",
  "statusHistory": [{ "status": "RECEIVED", "at": "…" }, "…"],
  "droneSerial": "DRONE-01",
  "cameraSerial": "CAM-01",
  "mode": "rgb",
  "source": "ZoomCamera",
  "zoom": 2,
  "width": 4000,
  "height": 3000,
  "captureDate": "2026-12-01T10:01:00Z",
  "position": { "latitude": -38.951, "longitude": -68.06 },
  "waypointId": "WP-01",
  "routeId": "aaaaaaaa-0000-4000-8000-000000000001",
  "groupId": "<uuid del batch>",
  "processedBy": "service-oil-spills",
  "detectionsCount": 1,
  "failure": null,
  "createdAt": "…",
  "updatedAt": "…"
}
```

Estados posibles: `RECEIVED`, `ASSOCIATING`, `WAYPOINT_CHECK`, `WAYPOINT_MATCHED`, `QUEUED`, `PROCESSED`, `ERROR`, `FAILED`, `DUPLICATE`, `UNASSOCIATED`. La respuesta puede incluir campos internos adicionales.

### `GET /api/images`
Query (todas opcionales): `status`, `waypointId`, `droneSerial`, `page` (≥ 1, default 1), `limit` (1–100, default 20).

- `200 { "items": [imagen], "total": n, "page": n, "limit": n }` — ordenado por creación descendente.
- `400 { "error": "…" }` si `page`, `limit` o `status` son inválidos.

### `GET /api/images/:id`
`200` imagen · `400 { "error": "id must be a uuid" }` · `404 { "error": "Image not found" }`.

### `GET /api/images/:id/status-history`
Historial de transiciones en orden cronológico. Equivale a la consulta del historial en la base de datos.

```json
[
  { "status": "RECEIVED", "at": "…" },
  { "status": "WAYPOINT_MATCHED", "at": "…", "meta": { "waypointId": "WP-01" } },
  { "status": "QUEUED", "at": "…", "meta": { "batchId": "<uuid>" } },
  { "status": "PROCESSED", "at": "…" }
]
```
`meta` aparece solo en algunas transiciones. Mismos códigos `400` / `404` que `GET /api/images/:id`.

---

## 3. Detecciones

### `GET /api/images/:id/detections` · `GET /api/detections`
Lista de detecciones (de una imagen, o todas).

```json
{
  "id": "<uuid>",
  "imageId": "<uuid>",
  "typeId": "a164e422-9c2a-43ca-95ea-a40fb5823fa6",
  "typeName": "OIL_SPILL_TERRAIN",
  "status": "VALIDATION_REQUIRED",
  "severity": "HIGH",
  "confidence": 0.93,
  "boundingBox": { "x_top_left": 120, "y_top_left": 80, "x_bottom_right": 420, "y_bottom_right": 300 },
  "createdAt": "…"
}
```

El bounding box está expresado en píxeles de la imagen original (origen en la esquina superior izquierda).

---

## 4. Buffer por dron

### `GET /api/buffer/batches` · `GET /api/buffer/batches/:id`
```json
{
  "id": "<uuid>",
  "droneSerial": "DRONE-01",
  "status": "PENDING | DISPATCHED",
  "imageIds": ["<uuid>"],
  "createdAt": "…",
  "expiresAt": "…",
  "dispatchedAt": "… | null"
}
```
`404 { "error": "Batch not found" }` si el id no existe.

---

## 5. Resultado del servicio de IA

### `POST /api/ai/results`
Simula la respuesta del servicio de IA para una o más imágenes.

**Body**

```json
{
  "files": [
    {
      "id": "<uuid de imagen>",
      "status": "COMPLETED",
      "exception": "solo si status = ERROR (opcional)",
      "detections": [
        { "typeId": "a164e422-9c2a-43ca-95ea-a40fb5823fa6", "confidence": 0.9,
          "boundingBox": { "x_top_left": 10, "y_top_left": 10, "x_bottom_right": 200, "y_bottom_right": 150 } }
      ]
    }
  ]
}
```

**Respuestas**

- `400 { "error": "files must be a non-empty array" }` si `files` falta o está vacío.
- `200 { "updated": [...], "rejected": [...] }`. Cada archivo se procesa de forma independiente:
  - `updated`: `{ "id", "ok": true, "status": "<nuevo estado de la imagen>" }`
  - `rejected`: `{ "id", "ok": false, "code", "reason" }` con `code`:
    - `400`: `id` no es UUID, `status` distinto de `COMPLETED`/`ERROR`, o `boundingBox` inválido (números, `x_top_left < x_bottom_right`, `y_top_left < y_bottom_right`, valores ≥ 0 y dentro de las dimensiones de la imagen).
    - `404`: la imagen no existe.
    - `409`: la imagen no está en `QUEUED`, `PROCESSED` o `ERROR`.

Reglas de estado: `COMPLETED` → `PROCESSED`; `ERROR` → `ERROR`; una imagen en `ERROR` permanece en `ERROR`. Las detecciones se crean cuando el resultado es `COMPLETED` y la imagen queda en `PROCESSED`.

### Mensaje enviado a la IA (visible en `GET /__test/ai-queue`)

```json
{
  "batchId": "<uuid>",
  "sns_legacy": false,
  "files": [
    {
      "id": "<uuid de imagen>",
      "bucket": "uali-images",
      "src": "…/raw/pad_spill_001.jpg",
      "dst": "…/processed/pad_spill_001.jpg",
      "waypoint_tag": {
        "route_type": ["oilpad_inspection"],
        "location_type": ["pad"],
        "asset_type_face": ["pad"],
        "intention_mode": ["detail"]
      }
    }
  ]
}
```

---

## 6. Datos de referencia

### `GET /api/routes`
`[{ "id", "name", "status": "active" | "inactive", "inspectionType": "oilpad" | "powerline" }]`

### `GET /api/waypoints` (query opcional `routeId`)
```json
{ "id": "WP-01", "routeId": "<uuid>", "geodataId": "G-PAD-01 | null",
  "latitude": -38.951, "longitude": -68.06,
  "tags": { "route_type": [], "location_type": [], "asset_type_face": [], "intention_mode": [] } }
```

---

## 7. Hooks de testing (no son parte del producto)

| Método y ruta | Descripción |
|---|---|
| `POST /__test/reset` | Limpia imágenes, detecciones, batches y cola de IA, y restaura la configuración |
| `GET /__test/ai-queue` | Mensajes enviados a la IA (no se vacía hasta el próximo `reset`) |
| `GET /__test/config` | Configuración vigente |
| `PUT /__test/config` | Modifica la configuración. Devuelve la configuración resultante |

**Configuración** (valores por defecto):

| Campo | Default | Descripción |
|---|---|---|
| `stepMs` | 100 | Demora entre estados del ciclo de vida |
| `batchTtlMs` | 2000 | Ventana del buffer (se reinicia con cada imagen del mismo dron) |
| `aiDelayMs` | 300 | Demora de la respuesta de la IA |
| `preventDuplicateImage` | `true` | Si está activa, las imágenes duplicadas pasan a `DUPLICATE` |

---

## 8. Convenciones del simulador de IA

La IA simulada decide por el **nombre del archivo**:

| El nombre contiene | Comportamiento |
|---|---|
| `silent` | No responde nunca (la imagen queda en `QUEUED`) |
| `error` | Responde `ERROR` |
| `spill` | Si la imagen califica para derrames, detecta un derrame (bounding box fijo) |

Cualquier otro nombre devuelve `COMPLETED` sin detecciones.
