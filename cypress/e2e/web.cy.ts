import {
  api,
  configureSimulator,
  defaultMetadata,
  getDetections,
  missionId,
  runApi,
  resetSimulator,
  submitImage,
  waitForImageStatus,
} from '../support/test-support';
import { dashboardPage } from '../page/dashboard.page';

interface ObservedImage {
  id: string;
  fileName: string;
  status: string;
  waypointId?: string | null;
  detectionsCount?: number;
  droneSerial?: string | null;
  zoom?: number | null;
}

interface ImageListResponse {
  items: ObservedImage[];
}

interface DashboardUpload {
  fileName: string;
  waypoint?: string;
  mode?: string;
  zoom?: string;
  drone?: string;
}

async function findImageByFileName(fileName: string): Promise<ObservedImage> {
  const deadline = Date.now() + 10_000;

  while (Date.now() < deadline) {
    const response = await api.get('/api/images?limit=100');
    if (!response.ok) {
      throw new Error(`Image list failed with HTTP ${response.status}`);
    }

    const body = (await response.json()) as ImageListResponse;
    const image = body.items.find((item) => item.fileName === fileName);
    if (image) return image;

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`Image ${fileName} was not listed within 10000ms`);
}

async function getObservedImage(id: string): Promise<ObservedImage> {
  const response = await api.get(`/api/images/${id}`);
  if (!response.ok) {
    throw new Error(`Image lookup failed with HTTP ${response.status}`);
  }
  return (await response.json()) as ObservedImage;
}

function submitDashboardUpload(options: DashboardUpload): void {
  cy.get('#waypoint').select(options.waypoint ?? 'WP-02');
  cy.get('#file-name')
    .clear()
    .type(options.fileName, {
      parseSpecialCharSequences: false,
      delay: 0,
      timeout: 15_000,
    });
  cy.get('#mode').select(options.mode ?? 'rgb');

  const zoom = options.zoom ?? '2';
  cy.get('#zoom').clear();
  if (zoom !== '') cy.get('#zoom').type(zoom);

  const drone = options.drone ?? 'DRONE-HALLAZGO';
  cy.get('#drone').clear();
  if (drone !== '') cy.get('#drone').type(drone);

  cy.contains('button', 'Enviar evento').click();
}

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

  // Qué: Comprueba de punta a punta el flujo visible del derrame desde la UI.
  // Cómo: Carga una imagen elegible desde el formulario y espera hasta verla procesada con detección en el dashboard.
  // Para qué: Valida que la subida web, el procesamiento, el estado final y el detalle visual estén conectados.
  it('TC-UI-FLOW-001 [RIESGO ALTO][@risk] completa desde la UI la subida, el procesamiento y la detección visible', () => {
    const fileName = 'ui-flow-spill.jpg';

    dashboardPage.visit();
    submitDashboardUpload({
      fileName,
      waypoint: 'WP-01',
      mode: 'rgb',
      zoom: '2',
      drone: 'DRONE-UI-FLOW-001',
    });

    runApi(async () => {
      const image = await findImageByFileName(fileName);
      const processed = await waitForImageStatus(image.id, 'PROCESSED');
      const detections = await getDetections(image.id);

      expect(processed.status).to.equal('PROCESSED');
      expect(processed.waypointId).to.equal('WP-01');
      expect(processed.detectionsCount).to.equal(1);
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

      return { id: image.id };
    }).then(({ id }) => {
      dashboardPage.visit();
      dashboardPage.filterByStatus('PROCESSED');
      dashboardPage.imageRow(id).should('be.visible');
      dashboardPage.imageStatusBadge(id).should('have.text', 'PROCESSED');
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
      dashboardPage.boundingBox().should('have.attr', 'width', '300');
      dashboardPage.boundingBox().should('have.attr', 'height', '220');
      dashboardPage.boundingBox().should('have.attr', 'data-x2', '420');
      dashboardPage.boundingBox().should('have.attr', 'data-y2', '300');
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

  // Qué: Comprueba el límite de filas visibles en el dashboard.
  // Cómo: Crea 207 imágenes, consulta dos páginas por API y cuenta las filas en la UI.
  // Para qué: Documenta que existen más registros que los accesibles desde la tabla.
  it('TC-HALLAZGO-H1 reproduce el límite de 100 filas del dashboard', function () {
    this.timeout(90_000);

    return runApi(async () => {
      for (let index = 0; index < 207; index += 1) {
        await submitImage(`h1-page-limit-${index}.jpg`, { metadata: null });
      }

      const firstResponse = await api.get('/api/images?page=1&limit=100');
      const secondResponse = await api.get('/api/images?page=2&limit=100');
      const firstPage = (await firstResponse.json()) as ImageListResponse & {
        total: number;
      };
      const secondPage = (await secondResponse.json()) as ImageListResponse;

      expect(firstResponse.status).to.equal(200);
      expect(secondResponse.status).to.equal(200);
      expect(firstPage.total).to.equal(207);
      expect(firstPage.items).to.have.length(100);
      expect(secondPage.items).to.have.length(100);
      expect(
        secondPage.items.some((image) =>
          firstPage.items.some((firstImage) => firstImage.id === image.id),
        ),
      ).to.equal(false);
    }).then(() => {
      dashboardPage.visit();
      cy.contains('Mostrando 100 imágenes').should('be.visible');
      dashboardPage.visibleImageRows().should('have.length', 100);
      cy.contains('button', /siguiente|anterior|cargar más/i).should(
        'not.exist',
      );
    });
  });

  // Qué: Comprueba si imágenes distintas pueden mostrarse con filas idénticas.
  // Cómo: Crea 99 imágenes con IDs diferentes y compara las celdas visibles de sus filas.
  // Para qué: Documenta la dificultad de distinguir registros desde la tabla.
  it('TC-HALLAZGO-H2 reproduce filas visibles idénticas para imágenes distintas', function () {
    this.timeout(60_000);
    const fileName = 'pad_spill_ui_001.jpg';

    return runApi(async () => {
      let lastId = '';
      for (let index = 0; index < 99; index += 1) {
        const { id } = await submitImage(fileName, {
          metadata: defaultMetadata({
            droneSerial: `DRONE-H2-${index}`,
            cameraSerial: `CAM-H2-${index}`,
            latitude: -38.956,
            longitude: -68.06,
          }),
        });
        lastId = id;
      }

      await waitForImageStatus(lastId, 'PROCESSED');
      const response = await api.get('/api/images?limit=100');
      const body = (await response.json()) as ImageListResponse & {
        total: number;
      };

      expect(response.status).to.equal(200);
      expect(body.total).to.equal(99);
      expect(body.items).to.have.length(99);
      expect(new Set(body.items.map((image) => image.id)).size).to.equal(99);
      expect(
        body.items.every(
          (image) =>
            image.fileName === fileName &&
            image.waypointId === 'WP-06' &&
            image.status === 'PROCESSED' &&
            image.detectionsCount === 0,
        ),
      ).to.equal(true);
    }).then(() => {
      dashboardPage.visit();
      dashboardPage.visibleImageRows().should('have.length', 99);
      dashboardPage.visibleImageRows().then(($rows) => {
        const displayedCells = $rows.toArray().map((row) =>
          Array.from(row.querySelectorAll('td')).map((cell) =>
            cell.textContent?.trim(),
          ),
        );

        expect(displayedCells[0]).to.deep.equal([
          fileName,
          'WP-06',
          'PROCESSED',
          '0',
        ]);
        expect(
          new Set(displayedCells.map((cells) => cells.join('|'))).size,
        ).to.equal(1);
      });
    });
  });

  // Qué: Comprueba qué sucede con el detalle abierto cuando su imagen desaparece tras un reset.
  // Cómo: Abre una imagen, reinicia el simulador y verifica las respuestas 404 y la excepción.
  // Para qué: Documenta el detalle obsoleto y el error observado en la UI.
  it('TC-HALLAZGO-H3 reproduce el detalle obsoleto y el TypeError tras un reset', () => {
    let observedError: string | undefined;

    return runApi(async () => {
      const { id } = await submitImage('reset-detail-spill.jpg', {
        metadata: defaultMetadata({
          droneSerial: 'DRONE-BUG-RESET',
          latitude: -38.952,
          longitude: -68.06,
        }),
      });
      await waitForImageStatus(id, 'PROCESSED');
      return id;
    }).then((id) => {
      dashboardPage.visit();
      dashboardPage.imageRow(id).should('be.visible');
      dashboardPage.openImageDetails(id);
      dashboardPage.imageDetails().should('be.visible');

      cy.on('uncaught:exception', (error) => {
        if (error.message.includes('dets.map is not a function')) {
          observedError = error.message;
          return false;
        }
        return undefined;
      });

      return runApi(async () => {
        await resetSimulator();
        const responses = await Promise.all([
          api.get(`/api/images/${id}`),
          api.get(`/api/images/${id}/status-history`),
          api.get(`/api/images/${id}/detections`),
        ]);
        return responses.map((response) => response.status);
      }).then((statuses) => {
        expect(statuses).to.deep.equal([404, 404, 404]);
        cy.contains('Mostrando 0 imágenes').should('be.visible');
        dashboardPage.imageDetails().should('be.visible');
        cy.wrap(null).should(() => {
          expect(observedError).to.contain('dets.map is not a function');
        });
      });
    });
  });

  // Qué: Comprueba cómo se muestran los archivos que la ingesta ignora.
  // Cómo: Envía archivos ignorados desde la UI y la API y revisa la lista y el filtro.
  // Para qué: Documenta que esos archivos no aparecen en la consulta de imágenes.
  it('TC-HALLAZGO-H4 reproduce que los archivos ignorados no quedan en la lista', () => {
    dashboardPage.visit();
    cy.get('#file-name').clear().type('drone-upload-video.mp4');
    cy.contains('button', 'Enviar evento').click();
    cy.contains('Evento ignored').should('be.visible');

    return runApi(async () => {
      const ignoredKeys = [
        `${missionId}/raw/telemetry.srt`,
        `${missionId}/raw/flight.dat`,
        `${missionId}/processed/already-processed.jpg`,
      ];
      const results = [];

      for (const key of ignoredKeys) {
        const response = await api.post('/api/lambda/events', { key });
        results.push({
          status: response.status,
          body: await response.json(),
        });
      }

      const imagesResponse = await api.get('/api/images?limit=100');
      const images = (await imagesResponse.json()) as ImageListResponse & {
        total: number;
      };

      return { results, images };
    }).then(({ results, images }) => {
      expect(results.map((result) => result.status)).to.deep.equal([
        200, 200, 200,
      ]);
      expect(results.map((result) => result.body.outcome)).to.deep.equal([
        'ignored',
        'ignored',
        'ignored',
      ]);
      expect(images.total).to.equal(0);
      cy.get('#filter')
        .find('option')
        .then(($options) => {
          expect(
            $options.toArray().map((option) => option.textContent?.trim()),
          ).not.to.include('IGNORED');
        });
    });
  });

  // Qué: Comprueba el comportamiento ante un nombre compuesto solo por la extensión.
  // Cómo: Envía .jpg desde la UI y consulta el nombre y estado de la imagen.
  // Para qué: Registra la aceptación observada sin definir la política de nombres esperada.
  it('TC-HALLAZGO-H5 registra que la UI acepta .jpg sin nombre base', () => {
    const fileName = '.jpg';
    dashboardPage.visit();
    submitDashboardUpload({ fileName, drone: 'DRONE-H5' });

    return runApi(async () => {
      const listed = await findImageByFileName(fileName);
      await waitForImageStatus(listed.id, 'PROCESSED');
      return getObservedImage(listed.id);
    }).then((image) => {
      expect(image.fileName).to.equal(fileName);
      expect(image.status).to.equal('PROCESSED');
    });
  });

  // Qué: Comprueba el comportamiento ante un zoom negativo.
  // Cómo: Envía una imagen con zoom -1 desde la UI y consulta el valor guardado.
  // Para qué: Registra la aceptación observada sin definir el rango de zoom esperado.
  it('TC-HALLAZGO-H6 registra que la UI acepta y guarda zoom negativo', () => {
    const fileName = 'h5-negative-zoom.jpg';
    dashboardPage.visit();
    submitDashboardUpload({
      fileName,
      drone: 'DRONE-BUG-H5-2',
      zoom: '-1',
    });

    return runApi(async () => {
      const listed = await findImageByFileName(fileName);
      await waitForImageStatus(listed.id, 'PROCESSED');
      return getObservedImage(listed.id);
    }).then((image) => {
      expect(image.fileName).to.equal(fileName);
      expect(image.status).to.equal('PROCESSED');
      expect(image.zoom).to.equal(-1);
    });
  });

  // Qué: Comprueba el comportamiento cuando se deja vacío el campo de dron.
  // Cómo: Envía una imagen sin serial desde la UI y consulta el valor guardado.
  // Para qué: Registra la aceptación observada sin definir la obligatoriedad del serial.
  it('TC-HALLAZGO-H7 registra que la UI acepta el dron vacío', () => {
    const fileName = 'h5-missing-drone.jpg';
    dashboardPage.visit();
    submitDashboardUpload({ fileName, drone: '' });

    return runApi(async () => {
      const listed = await findImageByFileName(fileName);
      await waitForImageStatus(listed.id, 'PROCESSED');
      return getObservedImage(listed.id);
    }).then((image) => {
      expect(image.fileName).to.equal(fileName);
      expect(image.status).to.equal('PROCESSED');
      expect(image.droneSerial).to.equal('');
    });
  });

  // Qué: Comprueba el comportamiento cuando se deja vacío el campo de zoom.
  // Cómo: Envía una imagen sin zoom desde la UI y consulta el valor guardado.
  // Para qué: Documenta que el campo vacío se registra como cero.
  it('TC-HALLAZGO-H8 registra que zoom vacío se guarda como cero', () => {
    const fileName = 'h5-missing-zoom.jpg';
    dashboardPage.visit();
    submitDashboardUpload({
      fileName,
      drone: 'DRONE-BUG-H5-4',
      zoom: '',
    });

    return runApi(async () => {
      const listed = await findImageByFileName(fileName);
      await waitForImageStatus(listed.id, 'PROCESSED');
      return getObservedImage(listed.id);
    }).then((image) => {
      expect(image.fileName).to.equal(fileName);
      expect(image.status).to.equal('PROCESSED');
      expect(image.zoom).to.equal(0);
    });
  });

  // Qué: Comprueba la aceptación de un nombre de archivo extenso.
  // Cómo: Envía desde la UI un nombre de 2052 caracteres y lo compara con el guardado.
  // Para qué: Registra el comportamiento observado sin establecer una longitud máxima.
  it('TC-HALLAZGO-H9 registra la aceptación de un nombre de 2052 caracteres', function () {
    this.timeout(30_000);
    const fileName = `${'a'.repeat(2048)}.jpg`;
    dashboardPage.visit();
    submitDashboardUpload({ fileName, drone: 'DRONE-H9' });

    return runApi(async () => {
      const listed = await findImageByFileName(fileName);
      await waitForImageStatus(listed.id, 'PROCESSED');
      return getObservedImage(listed.id);
    }).then((image) => {
      expect(fileName).to.have.length(2052);
      expect(image.fileName).to.equal(fileName);
      expect(image.status).to.equal('PROCESSED');
    });
  });

  // Qué: Comprueba la aceptación de caracteres especiales en el nombre del archivo.
  // Cómo: Envía un nombre con caracteres especiales desde la UI y lo compara con el guardado.
  // Para qué: Registra el comportamiento observado sin definir qué caracteres están permitidos.
  it('TC-HALLAZGO-H10 registra la aceptación de caracteres especiales en el nombre', () => {
    const fileName = "h5 special !@#$%^&()[]{}+=,;'.jpg";
    dashboardPage.visit();
    submitDashboardUpload({ fileName, drone: 'DRONE-H10' });

    return runApi(async () => {
      const listed = await findImageByFileName(fileName);
      await waitForImageStatus(listed.id, 'PROCESSED');
      return getObservedImage(listed.id);
    }).then((image) => {
      expect(image.fileName).to.equal(fileName);
      expect(image.status).to.equal('PROCESSED');
    });
  });
});
