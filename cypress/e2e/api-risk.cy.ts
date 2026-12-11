import {
  api,
  configureSimulator,
  defaultMetadata,
  getDetections,
  getImage,
  missionId,
  resetSimulator,
  runApi,
  submitImage,
  waitForImageStatus,
} from '../support/test-support';

const spillTypeId = 'a164e422-9c2a-43ca-95ea-a40fb5823fa6';

describe('Ciclo de vida de imágenes — API e integración de riesgo', () => {
  beforeEach(() =>
    runApi(async () => {
      await resetSimulator();
      await configureSimulator({
        stepMs: 5,
        batchTtlMs: 200,
        aiDelayMs: 20,
      });
    }),
  );

  afterEach(() => runApi(resetSimulator));

  // Qué: Comprueba el rechazo de claves con misión, carpeta o formato incorrectos.
  // Cómo: Prueba varios ejemplos inválidos y verifica rechazo sin registros.
  // Para qué: Evita que archivos mal identificados entren al procesamiento.
  it('TC-ING-003 [RIESGO ALTO][@risk] rechaza keys con segmentos, misión o extensión inválidos', () =>
    runApi(async () => {
      const invalidKeys = [
        'not-a-uuid/raw/image.jpg',
        `${missionId}/other/image.jpg`,
        `${missionId}/raw/image.gif`,
        `${missionId}/raw/nested/image.jpg`,
      ];

      for (const key of invalidKeys) {
        const response = await api.post('/api/lambda/events', { key });
        const result = await response.json();

        expect(response.status, key).to.equal(422);
        expect(result.outcome, key).to.equal('rejected');
      }

      const imagesResponse = await api.get('/api/images');
      expect((await imagesResponse.json()).total).to.equal(0);
    }));

  for (const missingField of ['captureDate', 'latitude', 'longitude']) {
    // Qué: Comprueba que la falta del dato indicado impida asociar la imagen.
    // Cómo: Quita un dato por caso y revisa FAILED, historial, detecciones y ausencia de despacho a IA.
    // Para qué: Evita procesar imágenes sin fecha o ubicación confiables.
    it(`TC-ASSOC-001 [RIESGO ALTO][@risk] pasa a FAILED si falta ${missingField}`, () =>
      runApi(async () => {
        const metadata: Record<string, unknown> = {
          ...defaultMetadata({
            droneSerial: `DRONE-MISSING-${missingField}`,
          }),
        };
        delete metadata[missingField];
        const { id } = await submitImage(`missing-${missingField}.jpg`, {
          metadata,
        });
        const image = await waitForImageStatus(id, 'FAILED');
        const historyResponse = await api.get(
          `/api/images/${id}/status-history`,
        );

        expect(image.status).to.equal('FAILED');
        expect(
          (await historyResponse.json()).map(
            (entry: { status: string }) => entry.status,
          ),
        ).to.contain('FAILED');
        expect(await getDetections(id)).to.have.length(0);

        const queueResponse = await api.get('/__test/ai-queue');
        const queue = await queueResponse.json();
        const queuedImageIds = queue.flatMap(
          (message: { files: Array<{ id: string }> }) =>
            message.files.map((file) => file.id),
        );
        expect(queuedImageIds).not.to.contain(id);
      }));
  }

  const associationCases = [
    {
      id: 'ASSOC-BOUNDARY-IN',
      label: 'a menos de un metro del waypoint',
      latitude: -38.951 + 0.00000899,
      expected: 'PROCESSED',
      matched: true,
    },
    {
      id: 'ASSOC-BOUNDARY-OUT',
      label: 'a más de un metro del waypoint',
      latitude: -38.951 + 0.0000105,
      expected: 'UNASSOCIATED',
      matched: false,
    },
    {
      id: 'ASSOC-NO-GEODATA',
      label: 'cerca de un waypoint sin geodata',
      latitude: -38.958,
      expected: 'UNASSOCIATED',
      matched: false,
    },
    {
      id: 'ASSOC-INACTIVE-ROUTE',
      label: 'cerca de un waypoint de ruta inactiva',
      latitude: -38.957,
      expected: 'UNASSOCIATED',
      matched: false,
    },
    {
      id: 'ASSOC-FAR',
      label: 'lejos de cualquier waypoint',
      latitude: -38.96,
      expected: 'UNASSOCIATED',
      matched: false,
    },
  ] as const;

  for (const scenario of associationCases) {
    // Qué: Comprueba si la posición cumple las reglas para encontrar un waypoint válido.
    // Cómo: Usa posiciones cercanas, lejanas o ligadas a rutas sin geodata/inactivas.
    // Para qué: Evita asignar la imagen a un punto incorrecto o enviarla sin asociación.
    it(`TC-${scenario.id} [RIESGO ALTO][@risk] ${scenario.label}`, () =>
      runApi(async () => {
        const metadata = defaultMetadata({
          droneSerial: scenario.id,
          latitude: scenario.latitude,
        });
        const { id } = await submitImage(
          `${scenario.id.toLowerCase()}.jpg`,
          { metadata },
        );
        const image = await waitForImageStatus(id, scenario.expected);

        expect(image.status).to.equal(scenario.expected);
        expect(
          image.statusHistory.some(
            (entry) => entry.status === 'WAYPOINT_MATCHED',
          ),
        ).to.equal(scenario.matched);
        if (scenario.matched) {
          expect(image.waypointId).to.equal('WP-01');
        }

        const queueResponse = await api.get('/__test/ai-queue');
        const queue = await queueResponse.json();
        if (scenario.matched) {
          expect(
            queue.flatMap((message: { files: Array<{ id: string }> }) =>
              message.files.map((file) => file.id),
            ),
          ).to.contain(id);
        } else {
          expect(queue).to.have.length(0);
        }
      }));
  }

  // Qué: Comprueba que capturas del mismo dron se envíen juntas con sus etiquetas.
  // Cómo: Envía dos imágenes y revisa que compartan lote y lleguen en un solo mensaje.
  // Para qué: Asegura que la IA reciba el grupo correcto y el contexto del waypoint.
  it('TC-BATCH-001 [RIESGO ALTO][@risk] agrupa imágenes del mismo dron en un batch y despacha sus tags', () =>
    runApi(async () => {
      await configureSimulator({ batchTtlMs: 500 });
      const first = await submitImage('same-drone-one-silent.jpg', {
        metadata: defaultMetadata({ droneSerial: 'DRONE-BATCH-SAME' }),
      });
      const second = await submitImage('same-drone-two-silent.jpg', {
        metadata: defaultMetadata({
          droneSerial: 'DRONE-BATCH-SAME',
          captureDate: '2026-12-01T10:01:01Z',
        }),
      });

      const firstImage = await waitForImageStatus(first.id, 'QUEUED');
      const secondImage = await waitForImageStatus(second.id, 'QUEUED');
      const queueResponse = await api.get('/__test/ai-queue');
      const queue = await queueResponse.json();
      const containingMessages = queue.filter(
        (message: { files: Array<{ id: string }> }) =>
          message.files.some(
            (file) => file.id === first.id || file.id === second.id,
          ),
      );

      expect(firstImage.groupId).to.equal(secondImage.groupId);
      expect(containingMessages).to.have.length(1);
      expect(
        containingMessages[0].files.map((file: { id: string }) => file.id),
      ).to.include.members([first.id, second.id]);
      expect(containingMessages[0].files[0].waypoint_tag).to.deep.include({
        route_type: ['oilpad_inspection'],
        location_type: ['pad'],
        asset_type_face: ['pad'],
        intention_mode: ['detail'],
      });
    }));

  // Qué: Comprueba que una nueva captura del mismo dron extienda la espera del lote.
  // Cómo: Añade otra imagen mientras el lote sigue pendiente y compara su vencimiento.
  // Para qué: Evita despachar un lote antes de incluir capturas consecutivas del dron.
  it('TC-BATCH-002 [RIESGO ALTO][@risk] reinicia la ventana deslizante al llegar una imagen del mismo dron', () =>
    runApi(async () => {
      await configureSimulator({ stepMs: 10, batchTtlMs: 1200 });
      const first = await submitImage('sliding-first-silent.jpg', {
        metadata: defaultMetadata({
          droneSerial: 'DRONE-SLIDING',
          cameraSerial: 'CAM-SLIDING-01',
        }),
      });

      const listBatches = async () => {
        const response = await api.get('/api/buffer/batches');
        const body = await response.text();
        if (!response.ok) {
          throw new Error(`Batch list failed with HTTP ${response.status}: ${body}`);
        }
        const payload = JSON.parse(body) as
          | Array<{
              id: string;
              status: string;
              expiresAt: string;
              imageIds: string[];
            }>
          | {
              id: string;
              status: string;
              expiresAt: string;
              imageIds: string[];
            };
        return Array.isArray(payload) ? payload : [payload];
      };

      const waitUntil = async (
        predicate: () => Promise<boolean>,
        timeout = 10_000,
      ) => {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeout) {
          if (await predicate()) return;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error(`Condition did not become true within ${timeout}ms`);
      };

      await waitUntil(async () =>
        (await listBatches()).some(
          (batch) =>
            batch.status === 'PENDING' && batch.imageIds.includes(first.id),
        ),
      );
      const pendingBatch = (await listBatches()).find(
        (batch) =>
          batch.status === 'PENDING' && batch.imageIds.includes(first.id),
      );
      if (!pendingBatch) {
        throw new Error('Pending batch was not visible after reaching PENDING status');
      }

      const second = await submitImage('sliding-second-silent.jpg', {
        metadata: defaultMetadata({
          droneSerial: 'DRONE-SLIDING',
          cameraSerial: 'CAM-SLIDING-02',
          captureDate: '2026-12-01T10:01:01Z',
        }),
      });
      await waitUntil(async () => {
        const response = await api.get(
          `/api/buffer/batches/${pendingBatch.id}`,
        );
        if (!response.ok) return false;
        const batch = await response.json();
        return batch.imageIds.length === 2;
      });
      const updatedBatchResponse = await api.get(
        `/api/buffer/batches/${pendingBatch.id}`,
      );
      const updatedBatch = await updatedBatchResponse.json();

      expect(Date.parse(updatedBatch.expiresAt)).to.be.greaterThan(
        Date.parse(pendingBatch.expiresAt),
      );
      await waitForImageStatus(first.id, 'QUEUED');
      await waitForImageStatus(second.id, 'QUEUED');
    }));

  const spillDecisionTable = [
    { id: 'PAD', waypoint: 'WP-01', mode: 'rgb', zoom: 2, detection: true },
    { id: 'BES', waypoint: 'WP-02', mode: 'rgb', zoom: 2, detection: true },
    { id: 'PCP', waypoint: 'WP-03', mode: 'rgb', zoom: 2, detection: true },
    { id: 'AIB', waypoint: 'WP-04', mode: 'rgb', zoom: 2, detection: false },
    { id: 'OVERVIEW', waypoint: 'WP-05', mode: 'rgb', zoom: 2, detection: false },
    { id: 'POWERLINE', waypoint: 'WP-06', mode: 'rgb', zoom: 2, detection: false },
    { id: 'THERMAL', waypoint: 'WP-01', mode: 'thermal', zoom: 2, detection: false },
    { id: 'ZOOM-1', waypoint: 'WP-01', mode: 'rgb', zoom: 1, detection: false },
  ] as const;

  const waypointPositions: Record<
    string,
    { latitude: number; longitude: number }
  > = {
    'WP-01': { latitude: -38.951, longitude: -68.06 },
    'WP-02': { latitude: -38.952, longitude: -68.06 },
    'WP-03': { latitude: -38.953, longitude: -68.06 },
    'WP-04': { latitude: -38.954, longitude: -68.06 },
    'WP-05': { latitude: -38.955, longitude: -68.06 },
    'WP-06': { latitude: -38.956, longitude: -68.06 },
  };

  for (const scenario of spillDecisionTable) {
    // Qué: Comprueba si la combinación de ruta, activo, intención, tipo y zoom permite detectar derrames.
    // Cómo: Cambia una condición por caso y revisa si se crea o no una detección.
    // Para qué: Reduce derrames omitidos y falsas alarmas por capturas no elegibles.
    it(`TC-DT-${scenario.id} [RIESGO ALTO][@risk] ${scenario.detection ? 'detecta' : 'no detecta'} derrame para ${scenario.id}`, () =>
      runApi(async () => {
        const position = waypointPositions[scenario.waypoint];
        const metadata = defaultMetadata({
          droneSerial: `DRONE-DT-${scenario.id}`,
          latitude: position.latitude,
          longitude: position.longitude,
          mode: scenario.mode,
          zoom: scenario.zoom,
        });
        const { id } = await submitImage(
          `decision-spill-${scenario.id.toLowerCase()}.jpg`,
          { metadata },
        );

        await waitForImageStatus(id, 'PROCESSED');
        const detections = await getDetections(id);

        if (scenario.detection) {
          expect(detections).to.have.length(1);
          expect(detections[0]).to.include({
            typeName: 'OIL_SPILL_TERRAIN',
            status: 'VALIDATION_REQUIRED',
          });
          expect(detections[0].boundingBox).to.deep.equal({
            x_top_left: 120,
            y_top_left: 80,
            x_bottom_right: 420,
            y_bottom_right: 300,
          });
        } else {
          expect(detections).to.have.length(0);
        }
      }));
  }

  // Qué: Comprueba de punta a punta una imagen válida con derrame.
  // Cómo: Sigue el archivo desde la subida hasta la detección y verifica historial y caja.
  // Para qué: Confirma que las partes principales del flujo funcionen conectadas.
  it('TC-FLOW-001 [RIESGO ALTO][@risk] completa ingesta, asociación, batch, mensaje IA, historial y bounding box', () =>
    runApi(async () => {
      const { id } = await submitImage('pad-spill-flow.jpg');
      const image = await waitForImageStatus(id, 'PROCESSED');
      const historyResponse = await api.get(
        `/api/images/${id}/status-history`,
      );
      const history = (await historyResponse.json()) as Array<{
        status: string;
        at: string;
        meta?: Record<string, unknown>;
      }>;
      const queueResponse = await api.get('/__test/ai-queue');
      const queue = await queueResponse.json();
      const batchResponse = await api.get(
        `/api/buffer/batches/${image.groupId}`,
      );
      const batch = await batchResponse.json();
      const detections = await getDetections(id);

      expect(history.map((entry) => entry.status)).to.deep.equal([
        'RECEIVED',
        'ASSOCIATING',
        'WAYPOINT_CHECK',
        'WAYPOINT_MATCHED',
        'QUEUED',
        'PROCESSED',
      ]);
      expect(
        history.every(
          (entry, index) =>
            index === 0 ||
            Date.parse(entry.at) >= Date.parse(history[index - 1].at),
        ),
      ).to.equal(true);
      expect(
        history.find((entry) => entry.status === 'WAYPOINT_MATCHED')?.meta,
      ).to.include({ waypointId: 'WP-01' });
      expect(batch.status).to.equal('DISPATCHED');
      expect(batch.imageIds).to.contain(id);
      expect(queue).to.have.length(1);
      expect(queue[0].files[0].waypoint_tag).to.deep.include({
        route_type: ['oilpad_inspection'],
        location_type: ['pad'],
        asset_type_face: ['pad'],
        intention_mode: ['detail'],
      });
      expect(detections).to.have.length(1);
      expect(detections[0]).to.include({
        typeId: spillTypeId,
        typeName: 'OIL_SPILL_TERRAIN',
        status: 'VALIDATION_REQUIRED',
      });
      expect(detections[0].boundingBox).to.deep.equal({
        x_top_left: 120,
        y_top_left: 80,
        x_bottom_right: 420,
        y_bottom_right: 300,
      });
    }));

  // Qué: Comprueba el batch, el mensaje de IA y los resultados sin respuesta o con error.
  // Cómo: Sigue dos eventos hasta el despacho y verifica QUEUED y ERROR como estados finales.
  // Para qué: Confirma que el flujo se despache y conserve el resultado correspondiente.
  it('TC-AI-001 [RIESGO ALTO][@risk] verifica el batch y mensaje de IA para QUEUED sin respuesta y ERROR', () =>
    runApi(async () => {
      const silent = await submitImage('capture-silent.jpg');
      const failed = await submitImage('capture-error.jpg');
      const silentImage = await waitForImageStatus(silent.id, 'QUEUED');
      const failedImage = await waitForImageStatus(failed.id, 'ERROR');

      for (const image of [silentImage, failedImage]) {
        if (!image.groupId) {
          throw new Error(`Image ${image.id} did not include a batch ID`);
        }
        const batchResponse = await api.get(
          `/api/buffer/batches/${image.groupId}`,
        );
        const batch = await batchResponse.json();
        expect(batch.status).to.equal('DISPATCHED');
        expect(batch.imageIds).to.contain(image.id);
      }

      const queueResponse = await api.get('/__test/ai-queue');
      const queue = await queueResponse.json();
      const sentImageIds = queue.flatMap(
        (message: { files: Array<{ id: string }> }) =>
          message.files.map((file) => file.id),
      );
      expect(sentImageIds).to.include.members([silent.id, failed.id]);
      expect(silentImage.statusHistory.map((entry) => entry.status)).not.to.contain(
        'PROCESSED',
      );
      expect(failedImage.statusHistory.map((entry) => entry.status)).to.contain(
        'QUEUED',
      );
      expect(
        failedImage.statusHistory[failedImage.statusHistory.length - 1]?.status,
      ).to.equal('ERROR');
    }));

  // Qué: Comprueba que se rechacen cajas imposibles o fuera del tamaño de la imagen.
  // Cómo: Prueba coordenadas invertidas, negativas, excesivas y con tipo incorrecto.
  // Para qué: Evita guardar detecciones mal ubicadas o imposibles de mostrar correctamente.
  it('TC-AI-003 [RIESGO ALTO][@risk] rechaza bounding boxes invertidos, negativos o fuera de dimensiones', () =>
    runApi(async () => {
      const { id } = await submitImage('invalid-box-silent.jpg');
      await waitForImageStatus(id, 'QUEUED');
      const invalidBoxes = [
        { x_top_left: 20, y_top_left: 0, x_bottom_right: 10, y_bottom_right: 10 },
        { x_top_left: 0, y_top_left: 20, x_bottom_right: 10, y_bottom_right: 10 },
        { x_top_left: -1, y_top_left: 0, x_bottom_right: 10, y_bottom_right: 10 },
        { x_top_left: 0, y_top_left: 0, x_bottom_right: 4001, y_bottom_right: 10 },
        { x_top_left: 0, y_top_left: 0, x_bottom_right: 10, y_bottom_right: 3001 },
        { x_top_left: 'zero', y_top_left: 0, x_bottom_right: 10, y_bottom_right: 10 },
      ];
      const response = await api.post('/api/ai/results', {
        files: invalidBoxes.map((boundingBox) => ({
          id,
          status: 'COMPLETED',
          detections: [{ typeId: spillTypeId, confidence: 0.9, boundingBox }],
        })),
      });
      const result = await response.json();

      expect(response.status).to.equal(200);
      expect(result.rejected).to.have.length(invalidBoxes.length);
      expect(
        result.rejected.every((item: { code: number }) => item.code === 400),
      ).to.equal(true);
      expect((await getImage(id)).status).to.equal('QUEUED');
      expect(await getDetections(id)).to.have.length(0);
    }));
});
