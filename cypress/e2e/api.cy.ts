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

describe('Ciclo de vida de imágenes — API e integración', () => {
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

  // Qué: Comprueba que se acepten imágenes JPG, JPEG y PNG.
  // Cómo: Envía un archivo por extensión y revisa que quede registrado.
  // Para qué: Asegura que los formatos de foto admitidos puedan iniciar el flujo.
  it('TC-ING-001 acepta las extensiones de imagen permitidas', () =>
    runApi(async () => {
      for (const extension of ['jpg', 'jpeg', 'png']) {
        const { id } = await submitImage(`valid-${extension}.${extension}`);
        const image = await getImage(id);

        expect(image.fileName).to.equal(`valid-${extension}.${extension}`);
        expect(image.statusHistory[0].status).to.equal('RECEIVED');
      }
    }));

  // Qué: Comprueba que videos, datos y archivos ya procesados se ignoren.
  // Cómo: Envía cuatro claves excluidas y confirma que no se creen imágenes.
  // Para qué: Evita procesar archivos que no son fotos nuevas.
  it('TC-ING-002 ignora extensiones excluidas y la carpeta processed', () =>
    runApi(async () => {
      const ignoredKeys = [
        `${missionId}/raw/telemetry.srt`,
        `${missionId}/raw/video.mp4`,
        `${missionId}/raw/data.dat`,
        `${missionId}/processed/already-processed.jpg`,
      ];

      for (const key of ignoredKeys) {
        const response = await api.post('/api/lambda/events', { key });
        const result = await response.json();

        expect(response.status).to.equal(200);
        expect(result.outcome).to.equal('ignored');
      }

      const imagesResponse = await api.get('/api/images');
      const images = await imagesResponse.json();
      expect(images.total).to.equal(0);
    }));

  // Qué: Comprueba que el evento no se acepte si falta la ubicación del archivo.
  // Cómo: Envía la clave omitida y una clave vacía y espera un error de validación.
  // Para qué: Evita crear registros sin una referencia al archivo subido.
  it('TC-ING-004 rechaza la key ausente o vacía', () =>
    runApi(async () => {
      for (const body of [{}, { key: '' }]) {
        const response = await api.post('/api/lambda/events', body);
        const result = await response.json();

        expect(response.status).to.equal(400);
        expect(result.error).to.equal('key is required');
      }
    }));

  // Qué: Comprueba que se rechacen avisos de subida no admitidos.
  // Cómo: Envía un evento de eliminación en vez de uno de creación.
  // Para qué: Impide iniciar el flujo ante un evento que no representa una subida válida.
  it('TC-ING-005 rechaza nombres de evento no soportados', () =>
    runApi(async () => {
      const response = await api.post('/api/lambda/events', {
        key: `${missionId}/raw/unsupported.jpg`,
        eventName: 'ObjectRemoved:Delete',
      });
      const result = await response.json();

      expect(response.status).to.equal(422);
      expect(result.outcome).to.equal('rejected');
      expect(result.reason).to.contain('Event name not supported');
    }));

  // Qué: Comprueba que las capturas de drones distintos no compartan un lote.
  // Cómo: Envía una imagen por dron y compara los identificadores de sus lotes.
  // Para qué: Mantiene cada grupo de procesamiento asociado al dron que lo produjo.
  it('TC-BATCH-003 separa imágenes de distintos drones en batches diferentes', () =>
    runApi(async () => {
      const first = await submitImage('drone-one-silent.jpg', {
        metadata: defaultMetadata({ droneSerial: 'DRONE-BATCH-01' }),
      });
      const second = await submitImage('drone-two-silent.jpg', {
        metadata: defaultMetadata({ droneSerial: 'DRONE-BATCH-02' }),
      });

      const firstImage = await waitForImageStatus(first.id, 'QUEUED');
      const secondImage = await waitForImageStatus(second.id, 'QUEUED');

      expect(firstImage.groupId).not.to.equal(secondImage.groupId);
    }));

  // Qué: Comprueba que una detección pueda ocupar los bordes de la imagen original.
  // Cómo: Envía una caja desde la esquina superior izquierda hasta las dimensiones máximas.
  // Para qué: Evita rechazar detecciones válidas en los límites de la foto.
  it('TC-AI-002 acepta un bounding box en los límites de la imagen original', () =>
    runApi(async () => {
      const { id } = await submitImage('manual-result-silent.jpg');
      await waitForImageStatus(id, 'QUEUED');
      const boundingBox = {
        x_top_left: 0,
        y_top_left: 0,
        x_bottom_right: 4000,
        y_bottom_right: 3000,
      };
      const response = await api.post('/api/ai/results', {
        files: [
          {
            id,
            status: 'COMPLETED',
            detections: [{ typeId: spillTypeId, confidence: 0.9, boundingBox }],
          },
        ],
      });
      const result = await response.json();
      const image = await waitForImageStatus(id, 'PROCESSED');
      const detections = await getDetections(id);

      expect(response.status).to.equal(200);
      expect(
        result.updated.some(
          (entry: { id: string; ok: boolean; status: string }) =>
            entry.id === id && entry.ok && entry.status === 'PROCESSED',
        ),
      ).to.equal(true);
      expect(image.status).to.equal('PROCESSED');
      expect(detections[0].boundingBox).to.deep.equal(boundingBox);

      const repeatedResult = await api.post('/api/ai/results', {
        files: [{ id, status: 'COMPLETED' }],
      });
      expect(repeatedResult.status).to.equal(200);
      expect(
        (await repeatedResult.json()).updated.some(
          (entry: { id: string; ok: boolean; status: string }) =>
            entry.id === id && entry.ok && entry.status === 'PROCESSED',
        ),
      ).to.equal(true);
    }));

  // Qué: Comprueba que el resultado de IA incluya al menos una imagen.
  // Cómo: Envía el campo ausente y una lista vacía.
  // Para qué: Evita aceptar respuestas de IA que no contienen resultados procesables.
  it('TC-AI-004 rechaza files ausente o vacío', () =>
    runApi(async () => {
      for (const body of [{}, { files: [] }]) {
        const response = await api.post('/api/ai/results', body);
        const result = await response.json();

        expect(response.status).to.equal(400);
        expect(result.error).to.equal('files must be a non-empty array');
      }
    }));

  // Qué: Comprueba que cada resultado de IA se valide por separado.
  // Cómo: Mezcla imágenes inválidas con una válida en una sola respuesta.
  // Para qué: Evita que un elemento defectuoso bloquee los resultados correctos del lote.
  it('TC-AI-005 devuelve rechazos independientes para IDs, estados y transiciones inválidas', () =>
    runApi(async () => {
      const queued = await submitImage('result-validation-silent.jpg');
      const independent = await submitImage('partial-result-silent.jpg');
      const failed = await submitImage('result-validation-missing.jpg', {
        metadata: { droneSerial: 'DRONE-MISSING', cameraSerial: 'CAM-MISSING' },
      });
      await waitForImageStatus(queued.id, 'QUEUED');
      await waitForImageStatus(independent.id, 'QUEUED');
      await waitForImageStatus(failed.id, 'FAILED');

      const response = await api.post('/api/ai/results', {
        files: [
          { id: 'not-a-uuid', status: 'COMPLETED' },
          {
            id: '22222222-2222-4222-8222-222222222222',
            status: 'COMPLETED',
          },
          { id: failed.id, status: 'COMPLETED' },
          { id: queued.id, status: 'FINISHED' },
          { id: independent.id, status: 'COMPLETED' },
        ],
      });
      const result = await response.json();

      expect(response.status).to.equal(200);
      expect(result.rejected.map((item: { code: number }) => item.code)).to.deep.equal(
        [400, 404, 409, 400],
      );
      expect(
        result.updated.some(
          (entry: { id: string; ok: boolean; status: string }) =>
            entry.id === independent.id &&
            entry.ok &&
            entry.status === 'PROCESSED',
        ),
      ).to.equal(true);
      expect((await getImage(queued.id)).status).to.equal('QUEUED');
      expect((await getImage(independent.id)).status).to.equal('PROCESSED');
    }));

  // Qué: Comprueba que un error final no se revierta con una respuesta posterior de éxito.
  // Cómo: Envía un resultado COMPLETED para una imagen que ya terminó en ERROR.
  // Para qué: Conserva un historial coherente y evita ocultar fallos previos.
  it('TC-AI-006 conserva ERROR terminal aunque reciba un resultado COMPLETED posterior', () =>
    runApi(async () => {
      const { id } = await submitImage('terminal-error.jpg');
      await waitForImageStatus(id, 'ERROR');
      const response = await api.post('/api/ai/results', {
        files: [
          {
            id,
            status: 'COMPLETED',
            detections: [
              {
                typeId: spillTypeId,
                confidence: 0.9,
                boundingBox: {
                  x_top_left: 10,
                  y_top_left: 10,
                  x_bottom_right: 200,
                  y_bottom_right: 150,
                },
              },
            ],
          },
        ],
      });
      const result = await response.json();

      expect(response.status).to.equal(200);
      expect(
        result.updated.some(
          (entry: { id: string; ok: boolean; status: string }) =>
            entry.id === id && entry.ok && entry.status === 'ERROR',
        ),
      ).to.equal(true);
      expect((await getImage(id)).status).to.equal('ERROR');
      expect(await getDetections(id)).to.have.length(0);
    }));

  // Qué: Comprueba la consulta de imágenes, historial, filtros y paginación.
  // Cómo: Busca estados concretos y prueba parámetros e identificadores inválidos.
  // Para qué: Asegura que operadores y otros sistemas puedan consultar datos fiables.
  it('TC-QUERY-001 consulta historial, detecciones, filtros y límites de imágenes', () =>
    runApi(async () => {
      const processed = await submitImage('query-spill.jpg');
      const queuedMetadata = defaultMetadata();
      const queued = await submitImage('query-silent.jpg', {
        metadata: queuedMetadata,
      });
      await waitForImageStatus(processed.id, 'PROCESSED');
      await waitForImageStatus(queued.id, 'QUEUED');

      const query = new URLSearchParams({
        status: 'QUEUED',
        droneSerial: queuedMetadata.droneSerial,
        waypointId: 'WP-01',
      });
      const filteredResponse = await api.get(`/api/images?${query}`);
      expect(filteredResponse.status).to.equal(200);
      const filtered = await filteredResponse.json();
      expect(filtered.items.map((image: { id: string }) => image.id)).to.contain(
        queued.id,
      );

      const invalidQuery = await api.get('/api/images?page=0&limit=101');
      expect(invalidQuery.status).to.equal(400);
      const invalidStatus = await api.get('/api/images?status=NOT_A_STATUS');
      expect(invalidStatus.status).to.equal(400);
      const paginatedResponse = await api.get('/api/images?page=1&limit=1');
      expect(paginatedResponse.status).to.equal(200);
      expect((await paginatedResponse.json()).items).to.have.length(1);
      const invalidHistory = await api.get(
        '/api/images/not-a-uuid/status-history',
      );
      expect(invalidHistory.status).to.equal(400);
      const missingHistory = await api.get(
        '/api/images/22222222-2222-4222-8222-222222222222/status-history',
      );
      expect(missingHistory.status).to.equal(404);
    }));

  // Qué: Comprueba que la consulta individual rechace un ID con formato inválido.
  // Cómo: Solicita una imagen usando un valor que no es UUID y valida el error exacto.
  // Para qué: Evita respuestas ambiguas cuando el cliente envía un identificador mal formado.
  it('TC-API-IMAGE-001 rechaza un ID que no tiene formato UUID', () =>
    runApi(async () => {
      const response = await api.get('/api/images/not-a-uuid');
      const body = await response.json();

      expect(response.status).to.equal(400);
      expect(body).to.deep.equal({ error: 'id must be a uuid' });
    }));

  // Qué: Comprueba que un UUID válido pero inexistente se informe como no encontrado.
  // Cómo: Consulta una imagen con un UUID válido que no existe y valida el error exacto.
  // Para qué: Distingue una imagen ausente de un ID con formato inválido.
  it('TC-API-IMAGE-002 devuelve error cuando el UUID no corresponde a una imagen', () =>
    runApi(async () => {
      const response = await api.get(
        '/api/images/22222222-2222-4222-8222-222222222222',
      );
      const body = await response.json();

      expect(response.status).to.equal(404);
      expect(body).to.deep.equal({ error: 'Image not found' });
    }));
});
