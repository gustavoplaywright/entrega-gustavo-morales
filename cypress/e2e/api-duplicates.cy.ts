import {
  api,
  configureSimulator,
  defaultMetadata,
  resetSimulator,
  runApi,
  submitImage,
  waitForImageStatus,
} from '../support/test-support';

describe('API — prevención de imágenes duplicadas', () => {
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

  // Qué: Comprueba que una segunda imagen idéntica se marque como duplicada y no llegue a IA.
  // Cómo: Envía dos eventos iguales y compara los IDs despachados con el estado del original.
  // Para qué: Evita procesar dos veces la misma captura y generar resultados repetidos.
  it('TC-DUP-001 [RIESGO ALTO][@risk] marca como DUPLICATE una imagen repetida cuando la prevención está activa', () =>
    runApi(async () => {
      const duplicateMetadata = defaultMetadata({
        droneSerial: 'DRONE-DUPLICATE',
        cameraSerial: 'CAM-DUPLICATE',
        captureDate: '2026-12-01T12:00:00Z',
        latitude: -38.951,
        longitude: -68.06,
      });
      const first = await submitImage('first-silent.jpg', {
        metadata: duplicateMetadata,
      });
      const second = await submitImage('second-silent.jpg', {
        metadata: duplicateMetadata,
      });

      const duplicate = await waitForImageStatus(second.id, 'DUPLICATE');
      const original = await waitForImageStatus(first.id, 'QUEUED');
      const queueResponse = await api.get('/__test/ai-queue');
      const queue = await queueResponse.json();
      const sentImageIds = queue.flatMap(
        (message: { files: Array<{ id: string }> }) =>
          message.files.map((file) => file.id),
      );

      expect(duplicate.status).to.equal('DUPLICATE');
      expect(original.status).not.to.equal('DUPLICATE');
      expect(sentImageIds).to.contain(first.id);
      expect(sentImageIds).not.to.contain(second.id);
    }));

  // Qué: Comprueba que la configuración permita aceptar duplicados cuando se desactiva la prevención.
  // Cómo: Apaga esa opción y envía dos capturas con los mismos datos identificatorios.
  // Para qué: Confirma que el ajuste de prevención tenga el efecto esperado.
  it('TC-DUP-002 permite continuar con un duplicado si la prevención está desactivada', () =>
    runApi(async () => {
      await configureSimulator({ preventDuplicateImage: false });
      const duplicateMetadata = defaultMetadata({
        droneSerial: 'DRONE-DUPLICATE-OFF',
        cameraSerial: 'CAM-DUPLICATE-OFF',
        captureDate: '2026-12-01T13:00:00Z',
      });
      const first = await submitImage('first-silent.jpg', {
        metadata: duplicateMetadata,
      });
      const second = await submitImage('second-silent.jpg', {
        metadata: duplicateMetadata,
      });

      const firstImage = await waitForImageStatus(first.id, 'QUEUED');
      const secondImage = await waitForImageStatus(second.id, 'QUEUED');

      expect(firstImage.status).to.equal('QUEUED');
      expect(secondImage.status).to.equal('QUEUED');
      expect(secondImage.statusHistory.map((entry) => entry.status)).to.contain(
        'WAYPOINT_MATCHED',
      );
    }));
});
