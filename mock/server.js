'use strict';
/**
 * Simulador "Image Lifecycle · Derrames" para la prueba técnica de QA.
 * Un único proceso en http://localhost:4000 que representa, de forma simplificada:
 *   - lambda de ingesta (POST /api/lambda/events)
 *   - client-data (lectura/escritura de imágenes y detecciones: /api/images, /api/detections ...)
 *   - buffer de batches por dron (/api/buffer/batches)
 *   - resultado del servicio de IA (POST /api/ai/results)
 * No modificar este archivo como parte de la prueba.
 */
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 4000);
const ROUTES = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/routes.json'), 'utf8'));
const WAYPOINTS = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/waypoints.json'), 'utf8'));

const defaults = () => ({
  stepMs: Number(process.env.STEP_MS || 100), // demora entre estados del ciclo de vida
  batchTtlMs: Number(process.env.BATCH_TTL_MS || 2000), // ventana del buffer (deslizante)
  aiDelayMs: Number(process.env.AI_DELAY_MS || 300), // demora de respuesta de la IA
  preventDuplicateImage: true,
});

const WAYPOINT_RADIUS_M = 1;
const SPILL_ASSET_TAGS = ['pad', 'bes', 'pcp'];
const OIL_SPILL_TERRAIN = 'a164e422-9c2a-43ca-95ea-a40fb5823fa6';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_EXT = ['jpg', 'jpeg', 'png'];
const IGNORED_EXT = ['srt', 'mp4', 'dat'];
const STATUSES = [
  'RECEIVED', 'ASSOCIATING', 'WAYPOINT_CHECK', 'WAYPOINT_MATCHED', 'QUEUED',
  'PROCESSED', 'ERROR', 'FAILED', 'DUPLICATE', 'UNASSOCIATED',
];

let cfg = defaults();
let state;
let gen = 0;
const timers = new Set();
const fresh = () => ({ seq: 0, images: new Map(), detections: new Map(), batches: new Map(), activeBatchByDrone: new Map(), aiQueue: [] });
const reset = () => { gen += 1; timers.forEach(clearTimeout); timers.clear(); state = fresh(); cfg = defaults(); };
reset();

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const later = (ms, fn) => {
  const myGen = gen;
  const t = setTimeout(() => { timers.delete(t); if (myGen === gen) fn(); }, ms);
  timers.add(t);
  return t;
};
const sleep = (ms) => new Promise((resolve) => later(ms, resolve));

const distanceM = (lat1, lon1, lat2, lon2) => {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

const setStatus = (img, status, meta) => {
  img.status = status;
  img.updatedAt = now();
  img.statusHistory.push({ status, at: img.updatedAt, ...(meta ? { meta } : {}) });
};

// ---------------------------------------------------------------- ciclo de vida
const findWaypoint = (lat, lon) => {
  const candidates = WAYPOINTS
    .filter((w) => w.geodataId && ROUTES.find((r) => r.id === w.routeId)?.status === 'active')
    .map((w) => ({ w, d: distanceM(lat, lon, w.latitude, w.longitude) }))
    .filter((c) => c.d <= WAYPOINT_RADIUS_M)
    .sort((a, b) => a.d - b.d);
  if (!candidates.length) return null;
  const min = candidates[0].d;
  return candidates.filter((c) => c.d === min)[0].w; // varios a igual distancia: toma el primero
};

// Un duplicado es una imagen que coincide con otra recibida ANTES (mismo dron, fecha de captura, cámara y posición).
const isDuplicate = (img) => [...state.images.values()].some((o) =>
  o.seq < img.seq && o.droneSerial === img.droneSerial && o.captureDate === img.captureDate
  && o.source === img.source && o.position?.latitude === img.position?.latitude
  && o.position?.longitude === img.position?.longitude);

const runLifecycle = async (img) => {
  await sleep(cfg.stepMs);
  setStatus(img, 'ASSOCIATING');
  await sleep(cfg.stepMs);

  const m = img.position;
  if (!img.captureDate || !m || typeof m.latitude !== 'number' || typeof m.longitude !== 'number') {
    img.failure = 'metadata missing or corrupted';
    return setStatus(img, 'FAILED', { reason: img.failure });
  }
  if (isDuplicate(img) && cfg.preventDuplicateImage) return setStatus(img, 'DUPLICATE');

  setStatus(img, 'WAYPOINT_CHECK');
  await sleep(cfg.stepMs);
  const wp = findWaypoint(m.latitude, m.longitude);
  if (!wp) return setStatus(img, 'UNASSOCIATED');

  img.waypointId = wp.id;
  img.routeId = wp.routeId;
  setStatus(img, 'WAYPOINT_MATCHED', { waypointId: wp.id });
  addToBatch(img);
};

// ---------------------------------------------------------------- buffer por dron
const addToBatch = (img) => {
  let batch = state.activeBatchByDrone.get(img.droneSerial);
  if (!batch) {
    batch = { id: uuid(), droneSerial: img.droneSerial, status: 'PENDING', imageIds: [], createdAt: now(), expiresAt: null, dispatchedAt: null };
    state.batches.set(batch.id, batch);
    state.activeBatchByDrone.set(img.droneSerial, batch);
  }
  batch.imageIds.push(img.id);
  img.groupId = batch.id;
  clearTimeout(batch.timer);
  batch.expiresAt = new Date(Date.now() + cfg.batchTtlMs).toISOString();
  batch.timer = later(cfg.batchTtlMs, () => dispatchBatch(batch));
  timers.add(batch.timer);
};

const dispatchBatch = (batch) => {
  state.activeBatchByDrone.delete(batch.droneSerial);
  batch.status = 'DISPATCHED';
  batch.dispatchedAt = now();
  const files = batch.imageIds.map((id) => {
    const img = state.images.get(id);
    const wp = WAYPOINTS.find((w) => w.id === img.waypointId);
    setStatus(img, 'QUEUED', { batchId: batch.id });
    return {
      id: img.id, bucket: img.bucket, src: img.filePath, dst: img.filePath.replace('/raw/', '/processed/'),
      waypoint_tag: {
        route_type: wp.tags.route_type, location_type: wp.tags.location_type,
        asset_type_face: wp.tags.asset_type_face, intention_mode: wp.tags.intention_mode,
      },
    };
  });
  const message = { batchId: batch.id, sns_legacy: false, files };
  state.aiQueue.push(message);
  files.forEach((f) => later(cfg.aiDelayMs, () => aiRespond(f)));
};

// ---------------------------------------------------------------- servicio de IA simulado
// Convenciones por nombre de archivo (para tener resultados determinísticos):
//   "silent" -> la IA nunca responde (la imagen queda en QUEUED)
//   "error"  -> la IA responde con ERROR
//   "spill"  -> si la imagen califica para derrames, la IA detecta un derrame
const qualifiesForSpills = (img, file) => {
  const route = ROUTES.find((r) => r.id === img.routeId);
  const tags = file.waypoint_tag;
  return route?.inspectionType === 'oilpad'
    && tags.asset_type_face.some((t) => SPILL_ASSET_TAGS.includes(t))
    && tags.intention_mode.includes('detail')
    && img.mode === 'rgb'
    && img.zoom === 2;
};

const aiRespond = (file) => {
  const img = state.images.get(file.id);
  if (!img || img.fileName.includes('silent')) return;
  if (img.fileName.includes('error')) {
    return applyAiResult(file.id, 'ERROR', [], 'inference failed');
  }
  const qualifies = qualifiesForSpills(img, file);
  img.processedBy = qualifies ? 'service-oil-spills' : 'none';
  const detections = qualifies && img.fileName.includes('spill')
    ? [{ typeId: OIL_SPILL_TERRAIN, confidence: 0.93, boundingBox: { x_top_left: 120, y_top_left: 80, x_bottom_right: 420, y_bottom_right: 300 } }]
    : [];
  return applyAiResult(file.id, 'COMPLETED', detections);
};

const validBox = (b, img) => b && ['x_top_left', 'y_top_left', 'x_bottom_right', 'y_bottom_right'].every((k) => typeof b[k] === 'number')
  && b.x_top_left >= 0 && b.y_top_left >= 0 && b.x_top_left < b.x_bottom_right && b.y_top_left < b.y_bottom_right
  && b.x_bottom_right <= img.width && b.y_bottom_right <= img.height;

// Regla de estado luego de la inferencia:
//   solo se acepta si la imagen está en QUEUED, PROCESSED o ERROR.
//   ERROR se mantiene ERROR. Con resultado ERROR -> ERROR; con COMPLETED -> PROCESSED.
const applyAiResult = (id, batchStatus, detections = [], exception) => {
  const img = state.images.get(id);
  if (!img) return { id, ok: false, code: 404, reason: 'Image not found' };
  if (!['QUEUED', 'PROCESSED', 'ERROR'].includes(img.status)) {
    return { id, ok: false, code: 409, reason: `Image has status ${img.status}. Updating after inference is only allowed for QUEUED, PROCESSED or ERROR` };
  }
  for (const d of detections) {
    if (!validBox(d.boundingBox, img)) return { id, ok: false, code: 400, reason: 'Invalid boundingBox' };
  }
  const next = img.status === 'ERROR' || batchStatus === 'ERROR' ? 'ERROR' : 'PROCESSED';
  if (next === 'ERROR' && exception) img.failure = exception;
  setStatus(img, next);
  if (next === 'PROCESSED') {
    detections.forEach((d) => {
      const det = {
        id: uuid(), imageId: id, typeId: d.typeId || OIL_SPILL_TERRAIN, typeName: 'OIL_SPILL_TERRAIN',
        status: 'VALIDATION_REQUIRED', severity: 'HIGH', confidence: d.confidence ?? null,
        boundingBox: d.boundingBox, createdAt: now(),
      };
      state.detections.set(det.id, det);
    });
    img.detectionsCount = [...state.detections.values()].filter((d) => d.imageId === id).length;
  }
  return { id, ok: true, status: img.status };
};

// ---------------------------------------------------------------- http
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// --- lambda de ingesta
app.post('/api/lambda/events', (req, res) => {
  const { bucket = 'uali-images', key, eventName = 'ObjectCreated:Put', metadata = {} } = req.body || {};
  if (typeof key !== 'string' || !key.trim()) return res.status(400).json({ error: 'key is required' });
  if (!['ObjectCreated:Put', 'ObjectCreated:Copy', 'ObjectCreated:CompleteMultipartUpload'].includes(eventName)) {
    return res.status(422).json({ outcome: 'rejected', reason: `Event name not supported: ${eventName}` });
  }
  const lower = key.toLowerCase();
  if (IGNORED_EXT.some((e) => lower.endsWith(`.${e}`))) return res.status(200).json({ outcome: 'ignored', reason: 'ignored extension' });
  if (key.split('/').includes('processed')) return res.status(200).json({ outcome: 'ignored', reason: 'already processed' });

  const parts = key.split('/');
  const [missionId, folder, fileName] = parts;
  const ext = fileName ? fileName.split('.').pop().toLowerCase() : '';
  if (parts.length !== 3 || !UUID_RE.test(missionId) || folder !== 'raw' || !VALID_EXT.includes(ext)) {
    return res.status(422).json({ outcome: 'rejected', reason: `Invalid key: ${key}` });
  }

  const ts = now();
  const img = {
    id: uuid(), seq: (state.seq += 1), fileName, filePath: key, bucket, missionId, status: 'RECEIVED',
    statusHistory: [{ status: 'RECEIVED', at: ts }],
    droneSerial: metadata.droneSerial ?? null, cameraSerial: metadata.cameraSerial ?? null,
    mode: metadata.mode ?? null, source: metadata.source ?? null, zoom: metadata.zoom ?? null,
    width: metadata.width ?? 4000, height: metadata.height ?? 3000,
    captureDate: metadata.captureDate ?? null,
    position: metadata.latitude !== undefined || metadata.longitude !== undefined
      ? { latitude: metadata.latitude, longitude: metadata.longitude } : null,
    waypointId: null, routeId: null, groupId: null, processedBy: null, detectionsCount: 0, failure: null,
    createdAt: ts, updatedAt: ts,
  };
  state.images.set(img.id, img);
  runLifecycle(img).catch((e) => { img.failure = e.message; setStatus(img, 'FAILED', { reason: e.message }); });
  res.status(202).json({ outcome: 'accepted', imageId: img.id });
});

// --- client-data (lectura)
const isUuid = (v) => UUID_RE.test(v);
const publicImage = (i) => i;
app.get('/api/images', (req, res) => {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);
  const { status, waypointId, droneSerial } = req.query;
  if (!Number.isInteger(page) || page < 1) return res.status(400).json({ error: 'page must be >= 1' });
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return res.status(400).json({ error: 'limit must be between 1 and 100' });
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'status is invalid' });
  let list = [...state.images.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (status) list = list.filter((i) => i.status === status);
  if (waypointId) list = list.filter((i) => i.waypointId === waypointId);
  if (droneSerial) list = list.filter((i) => i.droneSerial === droneSerial);
  res.json({ items: list.slice((page - 1) * limit, page * limit).map(publicImage), total: list.length, page, limit });
});
const getImage = (req, res) => {
  if (!isUuid(req.params.id)) { res.status(400).json({ error: 'id must be a uuid' }); return null; }
  const img = state.images.get(req.params.id);
  if (!img) { res.status(404).json({ error: 'Image not found' }); return null; }
  return img;
};
app.get('/api/images/:id', (req, res) => { const i = getImage(req, res); if (i) res.json(publicImage(i)); });
app.get('/api/images/:id/status-history', (req, res) => { const i = getImage(req, res); if (i) res.json(i.statusHistory); });
app.get('/api/images/:id/detections', (req, res) => {
  const i = getImage(req, res);
  if (i) res.json([...state.detections.values()].filter((d) => d.imageId === i.id));
});
app.get('/api/detections', (_req, res) => res.json([...state.detections.values()]));
app.get('/api/routes', (_req, res) => res.json(ROUTES));
app.get('/api/waypoints', (req, res) => {
  const { routeId } = req.query;
  res.json(routeId ? WAYPOINTS.filter((w) => w.routeId === routeId) : WAYPOINTS);
});

// --- buffer
app.get('/api/buffer/batches', (_req, res) => {
  res.json([...state.batches.values()].map(({ timer, ...b }) => b).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});
app.get('/api/buffer/batches/:id', (req, res) => {
  const b = state.batches.get(req.params.id);
  if (!b) return res.status(404).json({ error: 'Batch not found' });
  const { timer, ...pub } = b;
  res.json(pub);
});

// --- resultados de IA (callback)
app.post('/api/ai/results', (req, res) => {
  const { files } = req.body || {};
  if (!Array.isArray(files) || files.length === 0) return res.status(400).json({ error: 'files must be a non-empty array' });
  const results = files.map((f) => {
    if (!f || !isUuid(f.id)) return { id: f?.id ?? null, ok: false, code: 400, reason: 'id must be a uuid' };
    if (!['COMPLETED', 'ERROR'].includes(f.status)) return { id: f.id, ok: false, code: 400, reason: 'status must be COMPLETED or ERROR' };
    return applyAiResult(f.id, f.status, f.detections || [], f.exception);
  });
  res.status(200).json({ updated: results.filter((r) => r.ok), rejected: results.filter((r) => !r.ok) });
});

// --- hooks de testing
app.post('/__test/reset', (_req, res) => { reset(); res.json({ reset: true }); });
app.get('/__test/ai-queue', (_req, res) => res.json(state.aiQueue));
app.get('/__test/config', (_req, res) => res.json(cfg));
app.put('/__test/config', (req, res) => {
  const { batchTtlMs, stepMs, aiDelayMs, preventDuplicateImage } = req.body || {};
  if (batchTtlMs !== undefined) cfg.batchTtlMs = Number(batchTtlMs);
  if (stepMs !== undefined) cfg.stepMs = Number(stepMs);
  if (aiDelayMs !== undefined) cfg.aiDelayMs = Number(aiDelayMs);
  if (preventDuplicateImage !== undefined) cfg.preventDuplicateImage = Boolean(preventDuplicateImage);
  res.json(cfg);
});

app.use(express.static(path.join(__dirname, 'ui')));
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err.message);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => console.log(`Simulador listo en http://localhost:${PORT}  (batchTtl=${cfg.batchTtlMs}ms)`));
