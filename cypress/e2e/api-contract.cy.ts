import {
  api,
  configureSimulator,
  defaultMetadata,
  missionId,
  resetSimulator,
  runApi,
  submitImage,
  waitForImageStatus,
} from '../support/test-support';

const spillTypeId = 'a164e422-9c2a-43ca-95ea-a40fb5823fa6';
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Contrato OpenAPI — respuestas seleccionadas', () => {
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

  // Qué: Comprueba los campos principales de la respuesta al aceptar un evento de subida.
  // Cómo: Envía un evento válido y verifica el código HTTP, el resultado y el formato del ID.
  // Para qué: Asegura que el cliente pueda identificar la imagen aceptada.
  it('TC-CONTRACT-001 cumple AcceptedEvent al aceptar un evento de subida', () =>
    runApi(async () => {
      const response = await api.post('/api/lambda/events', {
        key: `${missionId}/raw/contract-event-silent.jpg`,
        eventName: 'ObjectCreated:Put',
        metadata: defaultMetadata(),
      });
      const body = await response.json();

      expect(response.status).to.equal(202);
      expect(body).to.have.property('outcome', 'accepted');
      expect(body.imageId).to.match(uuidPattern);
    }));

  // Qué: Comprueba campos seleccionados del listado de imágenes y de una imagen registrada.
  // Cómo: Envía una imagen, consulta el listado y valida su paginación, campos y tipos.
  // Para qué: Ayuda a detectar respuestas incompatibles para los consumidores de la API.
  it('TC-CONTRACT-002 cumple ImageList e Image al listar imágenes', () =>
    runApi(async () => {
      const { id } = await submitImage('contract-list-silent.jpg');
      const response = await api.get('/api/images');
      const body = await response.json();

      expect(response.status).to.equal(200);
      expect(body.items).to.be.an('array');
      expect(Number.isInteger(body.total)).to.equal(true);
      expect(body.total).to.be.at.least(1);
      expect(Number.isInteger(body.page)).to.equal(true);
      expect(body.page).to.be.at.least(1);
      expect(Number.isInteger(body.limit)).to.equal(true);
      expect(body.limit).to.be.within(1, 100);

      const image = body.items.find(
        (item: { id: string }) => item.id === id,
      );
      expect(image).to.exist;
      for (const property of [
        'id',
        'fileName',
        'filePath',
        'bucket',
        'missionId',
        'status',
        'statusHistory',
        'droneSerial',
        'cameraSerial',
        'mode',
        'source',
        'zoom',
        'width',
        'height',
        'captureDate',
        'position',
        'waypointId',
        'routeId',
        'groupId',
        'processedBy',
        'detectionsCount',
        'failure',
        'createdAt',
        'updatedAt',
      ]) {
        expect(image).to.have.property(property);
      }
      expect(image.id).to.match(uuidPattern);
      expect(image.fileName).to.be.a('string');
      expect(image.filePath).to.be.a('string');
      expect(image.bucket).to.be.a('string');
      expect(image.missionId).to.match(uuidPattern);
      expect(image.status).to.be.oneOf([
        'RECEIVED',
        'ASSOCIATING',
        'WAYPOINT_CHECK',
        'WAYPOINT_MATCHED',
        'QUEUED',
        'PROCESSED',
        'ERROR',
        'FAILED',
        'DUPLICATE',
        'UNASSOCIATED',
      ]);
      expect(image.statusHistory).to.be.an('array');
      expect(Number.isInteger(image.detectionsCount)).to.equal(true);
      expect(image.detectionsCount).to.be.at.least(0);
      expect(image.width).to.be.a('number');
      expect(image.height).to.be.a('number');
      expect(image.createdAt).to.be.a('string');
      expect(Date.parse(image.createdAt)).not.to.be.NaN;
      expect(image.updatedAt).to.be.a('string');
      expect(Date.parse(image.updatedAt)).not.to.be.NaN;
    }));

  // Qué: Comprueba los campos principales de la respuesta al procesar un resultado de IA.
  // Cómo: Envía un resultado COMPLETED para una imagen en QUEUED y verifica updated y rejected.
  // Para qué: Asegura que el cliente pueda reconocer qué imagen se procesó y su estado.
  it('TC-CONTRACT-003 cumple AIResultResponse al procesar un resultado', () =>
    runApi(async () => {
      const { id } = await submitImage('contract-result-silent.jpg');
      await waitForImageStatus(id, 'QUEUED');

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
                  y_top_left: 20,
                  x_bottom_right: 100,
                  y_bottom_right: 120,
                },
              },
            ],
          },
        ],
      });
      const body = await response.json();

      expect(response.status).to.equal(200);
      expect(body.updated).to.be.an('array');
      expect(body.updated).to.have.length(1);
      expect(body.rejected).to.be.an('array').that.is.empty;

      const updated = body.updated.find(
        (item: { id: string }) => item.id === id,
      );
      expect(updated).to.deep.include({
        id,
        ok: true,
        status: 'PROCESSED',
      });
      expect(updated.id).to.match(uuidPattern);
      expect(updated.status).to.be.oneOf(['PROCESSED', 'ERROR']);
    }));
});
