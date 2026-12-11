import {
  configureSimulator,
  defaultMetadata,
  runApi,
  resetSimulator,
  submitImage,
  waitForImageStatus,
} from '../support/test-support';
import { dashboardPage } from '../page/dashboard.page';

describe('Dashboard web — imágenes y filtros', () => {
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

  // Qué: Comprueba los filtros del dashboard y el conteo de detecciones por imagen.
  // Cómo: Muestra imágenes procesadas y con error, y cambia el filtro de estado.
  // Para qué: Ayuda al operador a encontrar resultados y reconocer imágenes sin detecciones.
  it('TC-UI-001 filtros del dashboard y distingue imágenes con y sin detecciones', () => {
    runApi(async () => {
      const spill = await submitImage('dashboard-spill.jpg');
      const clean = await submitImage('dashboard-clean.jpg', {
        metadata: defaultMetadata({
          droneSerial: 'DRONE-DASHBOARD-CLEAN',
          zoom: 1,
        }),
      });
      const failed = await submitImage('dashboard-error.jpg');
      await waitForImageStatus(spill.id, 'PROCESSED');
      await waitForImageStatus(clean.id, 'PROCESSED');
      await waitForImageStatus(failed.id, 'ERROR');
      return { spill, clean, failed };
    }).then(({ spill, clean, failed }) => {
      dashboardPage.visit();
      dashboardPage.imagesHeading().should('be.visible');
      dashboardPage.imageRow(spill.id).should('be.visible');
      dashboardPage.imageRow(clean.id).should('be.visible');
      dashboardPage
        .imageDetectionsCount(spill.id)
        .should('have.text', '1');
      dashboardPage
        .imageDetectionsCount(clean.id)
        .should('have.text', '0');

      dashboardPage.filterByStatus('ERROR');
      dashboardPage.imageRow(failed.id).should('be.visible');
      dashboardPage.imageRow(spill.id).should('not.exist');
      dashboardPage.filterByStatus('PROCESSED');
      dashboardPage.imageRow(spill.id).should('be.visible');
      dashboardPage.imageRow(clean.id).should('be.visible');
      dashboardPage.imageRow(failed.id).should('not.exist');
    });
  });

  // Qué: Comprueba que el detalle web muestre el historial y la detección de una imagen con derrame.
  // Cómo: Abre la fila y valida la secuencia de estados, el texto de detección y el recuadro SVG.
  // Para qué: Permite al operador revisar el recorrido de la imagen y ubicar visualmente el derrame.
  it('TC-UI-002 muestra el historial, la detección y su bounding box rojo', () => {
    runApi(async () => {
      const { id } = await submitImage('web-detail-spill.jpg', {
        metadata: defaultMetadata({ droneSerial: 'DRONE-WEB-DETAIL' }),
      });
      const image = await waitForImageStatus(id, 'PROCESSED');
      expect(image.detectionsCount).to.equal(1);
      return { id };
    }).then(({ id }) => {
      dashboardPage.visit();
      dashboardPage.imageRow(id).should('be.visible');
      dashboardPage.imageDetectionsCount(id).should('have.text', '1');
      dashboardPage.openImageDetails(id);

      dashboardPage.imageDetails().should('be.visible');
      dashboardPage.statusTimeline().should('have.length', 6);
      dashboardPage.statusTimeline().then(($items) => {
        expect(
          $items.toArray().map((item) => item.textContent?.trim()),
        ).to.deep.equal([
          'RECEIVED',
          'ASSOCIATING',
          'WAYPOINT_CHECK',
          'WAYPOINT_MATCHED',
          'QUEUED',
          'PROCESSED',
        ]);
      });
      dashboardPage.detectionSummary().should(
        'contain.text',
        'OIL_SPILL_TERRAIN',
      );
      dashboardPage.boundingBox().should('be.visible');
      dashboardPage.boundingBox().should('have.attr', 'stroke', '#dc2626');
      dashboardPage.boundingBox().should('have.attr', 'x', '120');
      dashboardPage.boundingBox().should('have.attr', 'y', '80');
    });
  });

  const statusFilters = [
    { value: '', label: 'TODOS', expectedCount: 7 },
    { value: 'QUEUED', label: 'QUEUED', expectedCount: 2 },
    { value: 'PROCESSED', label: 'PROCESSED', expectedCount: 1 },
    { value: 'ERROR', label: 'ERROR', expectedCount: 1 },
    { value: 'FAILED', label: 'FAILED', expectedCount: 1 },
    { value: 'DUPLICATE', label: 'DUPLICATE', expectedCount: 1 },
    { value: 'UNASSOCIATED', label: 'UNASSOCIATED', expectedCount: 1 },
  ] as const;

  for (const filter of statusFilters) {
    // Qué: Comprueba que el filtro muestre únicamente las imágenes del estado elegido.
    // Cómo: Genera registros de todos los estados mediante API y compara filas e IDs visibles.
    // Para qué: Permite al operador encontrar imágenes por estado sin mezclar resultados.
    it(`TC-UI-STATUS-${filter.label} filtra imágenes por estado`, () => {
      runApi(async () => {
        const queued = await submitImage('filter-queued-silent.jpg');
        const processed = await submitImage('filter-processed-spill.jpg');
        const error = await submitImage('filter-error-error.jpg');
        const failedMetadata: Record<string, unknown> = {
          ...defaultMetadata({ droneSerial: 'DRONE-FILTER-FAILED' }),
        };
        delete failedMetadata.captureDate;
        const failed = await submitImage('filter-failed.jpg', {
          metadata: failedMetadata,
        });
        const duplicateMetadata = defaultMetadata({
          droneSerial: 'DRONE-FILTER-DUPLICATE',
          cameraSerial: 'CAM-FILTER-DUPLICATE',
          captureDate: '2026-12-10T12:00:00Z',
        });
        const duplicateOriginal = await submitImage(
          'filter-duplicate-original-silent.jpg',
          { metadata: duplicateMetadata },
        );
        const duplicate = await submitImage(
          'filter-duplicate-copy-silent.jpg',
          { metadata: duplicateMetadata },
        );
        const unassociated = await submitImage('filter-unassociated.jpg', {
          metadata: defaultMetadata({
            droneSerial: 'DRONE-FILTER-UNASSOCIATED',
            latitude: -38.96,
          }),
        });

        const records = [
          { id: queued.id, status: 'QUEUED' },
          { id: processed.id, status: 'PROCESSED' },
          { id: error.id, status: 'ERROR' },
          { id: failed.id, status: 'FAILED' },
          { id: duplicateOriginal.id, status: 'QUEUED' },
          { id: duplicate.id, status: 'DUPLICATE' },
          { id: unassociated.id, status: 'UNASSOCIATED' },
        ];
        await Promise.all(
          records.map((record) =>
            waitForImageStatus(record.id, record.status),
          ),
        );
        return { records };
      }).then(({ records }) => {
        const expectedRecords =
          filter.label === 'TODOS'
            ? records
            : records.filter((record) => record.status === filter.label);
            cy.wrap('ESTADO_ACTUAL').should('eq', 'ESTADO_ESPERADO_ERRONEO');

        dashboardPage.visit();
        dashboardPage.filterByStatus(filter.value);
        dashboardPage
          .visibleImageRows()
          .should('have.length', filter.expectedCount);

        for (const record of expectedRecords) {
          dashboardPage.imageRow(record.id).should('be.visible');
          dashboardPage
            .imageStatusBadge(record.id)
            .should('have.text', record.status);
        }
      });
    });
  }
});
