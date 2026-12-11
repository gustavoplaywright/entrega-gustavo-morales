export const baseUrl = Cypress.config('baseUrl') ?? 'http://localhost:4000';
export const missionId = '11111111-1111-4111-8111-111111111111';

export interface ImageHistoryEntry {
  status: string;
  at: string;
  meta?: Record<string, unknown>;
}

export interface ImageResource {
  id: string;
  fileName: string;
  status: string;
  statusHistory: ImageHistoryEntry[];
  groupId?: string;
  waypointId?: string;
  detectionsCount?: number;
}

export interface ImageMetadata {
  droneSerial: string;
  cameraSerial: string;
  captureDate: string;
  latitude: number;
  longitude: number;
  mode: 'rgb' | 'thermal';
  source: 'ZoomCamera' | 'WideCamera' | 'InfraredCamera';
  zoom: number;
  width: number;
  height: number;
}

export interface Detection {
  id: string;
  imageId: string;
  typeId: string;
  typeName: string;
  status: string;
  boundingBox: {
    x_top_left: number;
    y_top_left: number;
    x_bottom_right: number;
    y_bottom_right: number;
  };
}

let imageSequence = 0;

export function defaultMetadata(
  overrides: Partial<ImageMetadata> = {},
): ImageMetadata {
  imageSequence += 1;
  return {
    droneSerial: `DRONE-QA-${imageSequence}`,
    cameraSerial: `CAM-QA-${imageSequence}`,
    captureDate: '2026-12-01T10:01:00Z',
    latitude: -38.951,
    longitude: -68.06,
    mode: 'rgb',
    source: 'ZoomCamera',
    zoom: 2,
    width: 4000,
    height: 3000,
    ...overrides,
  };
}

function request(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  data?: unknown,
): Promise<Response> {
  return fetch(new URL(path, baseUrl), {
    method,
    headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}

export const api = {
  get: (path: string) => request('GET', path),
  post: (path: string, data?: unknown) => request('POST', path, data),
  put: (path: string, data?: unknown) => request('PUT', path, data),
};

export function runApi<T>(
  callback: () => Promise<T>,
): Cypress.Chainable<T> {
  return cy.then(callback);
}

export async function resetSimulator(): Promise<void> {
  const response = await api.post('/__test/reset');
  if (response.status !== 200) {
    throw new Error(`Reset failed with HTTP ${response.status}: ${await response.text()}`);
  }
}

export async function configureSimulator(
  configuration: Record<string, unknown>,
): Promise<void> {
  const response = await api.put('/__test/config', configuration);
  if (!response.ok) {
    throw new Error(`Configuration failed with HTTP ${response.status}: ${await response.text()}`);
  }
}

export async function submitImage(
  fileName: string,
  options: {
    key?: string;
    eventName?: string;
    metadata?: Record<string, unknown> | ImageMetadata | null;
  } = {},
): Promise<{ id: string; body: Record<string, unknown> }> {
  const event: Record<string, unknown> = {
    key: options.key ?? `${missionId}/raw/${fileName}`,
    eventName: options.eventName ?? 'ObjectCreated:Put',
  };

  if (options.metadata === null) {
    delete event.metadata;
  } else {
    event.metadata = options.metadata ?? defaultMetadata();
  }

  const response = await api.post('/api/lambda/events', event);
  const body = (await response.json()) as Record<string, unknown>;
  if (response.status !== 202 || body.outcome !== 'accepted') {
    throw new Error(`Image upload failed with HTTP ${response.status}: ${JSON.stringify(body)}`);
  }
  if (typeof body.imageId !== 'string') {
    throw new Error(`Accepted event did not include imageId: ${JSON.stringify(body)}`);
  }

  return { id: body.imageId, body };
}

export async function getImage(id: string): Promise<ImageResource> {
  const response = await api.get(`/api/images/${id}`);
  const body = await response.text();
  if (response.status !== 200) {
    throw new Error(`Image lookup failed with HTTP ${response.status}: ${body}`);
  }
  return JSON.parse(body) as ImageResource;
}

export async function waitForImageStatus(
  id: string,
  expectedStatus: string,
  timeout = 15_000,
): Promise<ImageResource> {
  const startedAt = Date.now();
  let latestStatus = 'not received';

  while (Date.now() - startedAt < timeout) {
    const response = await api.get(`/api/images/${id}`);
    if (response.ok) {
      const image = (await response.json()) as ImageResource;
      latestStatus = image.status;
      if (image.status === expectedStatus) return image;
    } else {
      latestStatus = `HTTP ${response.status}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(
    `Image ${id} did not reach ${expectedStatus} within ${timeout}ms (last status: ${latestStatus})`,
  );
}

export async function getDetections(id: string): Promise<Detection[]> {
  const response = await api.get(`/api/images/${id}/detections`);
  const body = await response.text();
  if (response.status !== 200) {
    throw new Error(`Detection lookup failed with HTTP ${response.status}: ${body}`);
  }
  return JSON.parse(body) as Detection[];
}
