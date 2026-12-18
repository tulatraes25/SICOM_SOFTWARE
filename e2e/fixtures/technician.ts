import { test as base, expect, type Locator, type Page, type Route } from '@playwright/test';

export const LOCAL_ORIGIN = 'http://127.0.0.1:4173';
export const FICTIONAL_API = 'https://example.supabase.co';
export const USER_ID = '10000000-0000-4000-8000-000000000001';
export const ELEVATOR_ID = '20000000-0000-4000-8000-000000000001';
export const RECORD_ID = '30000000-0000-4000-8000-000000000001';
export const VISIT_ID = '40000000-0000-4000-8000-000000000001';
export const DATE = '2026-12-01';
export const TIMESTAMP = `${DATE}T12:00:00Z`;
export const BUILDING_NAME = 'Edificio de Prueba Mirador del Lago — Torre Norte';
export const ELEVATOR_CODE = 'QA-ASC-001';

export const fixtureUser = {
  id: USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'tecnico-visual@example.test',
  email_confirmed_at: TIMESTAMP,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  identities: [],
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
};

export const fixtureProfile = {
  id: USER_ID,
  full_name: 'Técnico de Prueba Visual',
  email: fixtureUser.email,
  role: 'technician',
  active: true,
  is_active: true,
  must_change_password: false,
  temporary_password_issued_at: null,
  password_changed_at: null,
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
};

export const fixtureElevator = {
  id: ELEVATOR_ID,
  code: ELEVATOR_CODE,
  building_id: '50000000-0000-4000-8000-000000000001',
  manufacturer: 'Fabricante de Prueba',
  model: 'Modelo QA',
  operational_status: 'operativo',
  conservation_status: 'conforme',
  contractual_status: 'activo',
  active: true,
  building: {
    id: '50000000-0000-4000-8000-000000000001',
    name: BUILDING_NAME,
    address: 'Calle de Prueba 123',
    locality: 'Localidad de Prueba',
    client: { name: 'Cliente Ficticio' },
  },
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
};

export interface ChecklistRow {
  id?: string;
  service_record_id: string;
  item_name: string;
  status: string;
  notes: string;
}

export interface FixturePhoto {
  id: string;
  service_record_id: string;
  storage_path: string;
  photo_type: string;
  created_at: string;
}

function makeChecklist(): ChecklistRow[] {
  return [
    'Estado de puertas',
    'Botonera de cabina',
    'Botoneras de piso',
    'Nivelación',
    'Iluminación de cabina',
    'Sala de máquinas',
    'Estado de control',
    'Estado de máquina de tracción y cables',
    'Estado del sistema hidráulico',
    'Sistema de freno',
    'Ruidos o vibraciones',
    'Limpieza general',
    'Seguridad general',
  ].map((item_name, index) => ({
    id: `60000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    service_record_id: RECORD_ID,
    item_name,
    status: item_name.includes('hidráulico') ? 'na' : 'ok',
    notes: index === 0 ? 'Observación ficticia guardada para comprobar la lectura.' : '',
  }));
}

function makeRecord() {
  return {
    id: RECORD_ID,
    elevator_id: ELEVATOR_ID,
    technician_id: USER_ID,
    status: 'draft',
    service_date: DATE,
    service_type: 'preventivo',
    operational_status_at_service: 'operativo',
    conservation_status_at_service: 'conforme',
    description: 'Mantenimiento ficticio para pruebas de navegación móvil.',
    observations: '',
    technical_report: 'Informe ficticio de comprobación visual.',
    elevator: fixtureElevator,
    checklist: makeChecklist(),
    photos: [] as FixturePhoto[],
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  };
}

export const fixtureVisit = {
  id: VISIT_ID,
  elevator_id: ELEVATOR_ID,
  technician_id: USER_ID,
  registered_by: USER_ID,
  entry_number: 7,
  visit_date: DATE,
  registered_at: TIMESTAMP,
  entry_type: 'preventive_maintenance',
  origin_type: 'maintenance',
  title: 'Visita ficticia de comprobación',
  description: 'Registro ficticio para verificar que el botón de apertura se ve en el celular.',
  status: 'approved',
  is_rectification: false,
  check_in_at: TIMESTAMP,
  check_out_at: `${DATE}T12:30:00Z`,
  duration_minutes: 30,
  elevator: fixtureElevator,
  technician: { full_name: fixtureProfile.full_name, email: fixtureProfile.email },
  created_at: TIMESTAMP,
  updated_at: TIMESTAMP,
};

export type CapturedWrite = { table: string; method: string; body: Record<string, unknown> | ChecklistRow[] | null };
export type FictionalRouteHandler = (route: Route, url: URL, backend: FictionalBackend) => Promise<boolean>;

export class FictionalBackend {
  record = makeRecord();
  records = [this.record];
  uploadedObjects = new Map<string, { bytes: Buffer; contentType: string; captureSource?: 'network' | 'browser-formdata' }>();
  observedUploadBodies = new Map<string, { bytes: Buffer; contentType: string }>();
  writes: CapturedWrite[] = [];
  unexpectedRequests: string[] = [];
  failNextSave = false;
  private handlers: FictionalRouteHandler[] = [];

  addHandler(handler: FictionalRouteHandler) {
    this.handlers.unshift(handler);
  }

  captureWrite(route: Route) {
    const request = route.request();
    const body = request.postData() ? request.postDataJSON() as CapturedWrite['body'] : null;
    const write = { table: new URL(request.url()).pathname.replace('/rest/v1/', ''), method: request.method(), body };
    this.writes.push(write);
    return write;
  }

  async json(route: Route, value: unknown, status = 200, count?: number) {
    await route.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-expose-headers': 'content-range',
        ...(count === undefined ? {} : { 'content-range': count > 0 ? `0-${count - 1}/${count}` : '*/0' }),
      },
      body: status === 204 ? '' : JSON.stringify(value),
    });
  }

  async handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === LOCAL_ORIGIN) {
      await route.continue();
      return;
    }
    if (url.origin === 'https://fonts.googleapis.com'
      && url.pathname === '/css2'
      && url.searchParams.get('family') === 'Inter:wght@300;400;500;600;700'
      && request.method() === 'GET') {
      // Keep visual tests offline: exercise the app's declared system-font fallback.
      // This known stylesheet is fulfilled locally; no remote font is downloaded.
      await route.fulfill({ status: 200, contentType: 'text/css', body: '/* Offline fixture: use the SICOM system-font fallback. */' });
      return;
    }

    // No request to a real API or another external host may leave this test.
    if (url.origin !== FICTIONAL_API) {
      this.unexpectedRequests.push(`${request.method()} ${url.origin}${url.pathname}`);
      await route.abort('blockedbyclient');
      return;
    }
    if (request.method() === 'OPTIONS') {
      await this.json(route, null, 204);
      return;
    }
    if (url.pathname === '/auth/v1/user') {
      await this.json(route, fixtureUser);
      return;
    }
    for (const handler of this.handlers) {
      if (await handler(route, url, this)) return;
    }

    const method = request.method();
    if (url.pathname.startsWith('/storage/v1/object/sign/') && method === 'POST') {
      const objectPath = decodeURIComponent(url.pathname.slice('/storage/v1/object/sign/'.length));
      if (!this.uploadedObjects.has(objectPath)) {
        await this.json(route, { message: 'Fictional photo does not exist.' }, 404);
      } else {
        await this.json(route, { signedURL: `/object/sign/${objectPath}?token=fictional-photo-signature` });
      }
      return;
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/') && method === 'GET') {
      const objectPath = decodeURIComponent(url.pathname.slice('/storage/v1/object/sign/'.length));
      const object = this.uploadedObjects.get(objectPath);
      if (object) {
        await route.fulfill({ status: 200, contentType: object.contentType, body: object.bytes, headers: { 'access-control-allow-origin': '*' } });
      } else await this.json(route, { message: 'Fictional photo does not exist.' }, 404);
      return;
    }
    if (url.pathname.startsWith('/storage/v1/object/service-photos/') && method === 'POST') {
      const objectPath = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
      const requestBytes = request.postDataBuffer();
      const contentType = request.headers()['content-type'] || 'application/octet-stream';
      let object: { bytes: Buffer; contentType: string } | undefined;
      if (requestBytes && contentType.startsWith('multipart/form-data')) {
        const form = await new Response(new Uint8Array(requestBytes), { headers: { 'content-type': contentType } }).formData();
        for (const entry of form.values()) {
          if (typeof entry !== 'string') object = { bytes: Buffer.from(await entry.arrayBuffer()), contentType: entry.type };
        }
      } else if (requestBytes) object = { bytes: requestBytes, contentType };
      const observedBody = this.observedUploadBodies.get(objectPath);
      let captureSource: 'network' | 'browser-formdata' = 'network';
      if (!object?.bytes.length && observedBody?.bytes.length) {
        // WebKit's intercepted multipart request omits file bytes. Use bytes observed
        // from the app's actual FormData before fetch, without replacing its request.
        object = observedBody;
        captureSource = 'browser-formdata';
      }
      if (!object?.bytes.length) {
        await this.json(route, { message: 'The fixture expects actual image bytes.' }, 400);
        return;
      }
      if (observedBody && !object.bytes.equals(observedBody.bytes)) {
        await this.json(route, { message: 'The received fixture image differs from the submitted FormData.' }, 400);
        return;
      }
      this.uploadedObjects.set(objectPath, { ...object, captureSource });
      await this.json(route, { Key: objectPath, Id: '70000000-0000-4000-8000-000000000001' });
      return;
    }

    const table = url.pathname.replace('/rest/v1/', '');
    const single = (request.headers().accept || '').includes('application/vnd.pgrst.object+json');
    const requestedId = url.searchParams.get('id')?.replace(/^eq\./, '');
    const selectedRecord = this.records.find(record => record.id === requestedId);

    if (table === 'rpc/save_service_record_draft' && method === 'POST') {
      const write = this.captureWrite(route);
      if (this.failNextSave) {
        this.failNextSave = false;
        await this.json(route, { code: 'TEST_SAVE_FAILURE', message: 'No se pudo guardar la prueba. Reintentá.', details: null, hint: null }, 503);
        return;
      }
      const args = write.body as { p_record_id: string; p_elevator_id: string; p_values: Record<string, unknown>; p_checklist: ChecklistRow[] };
      if (!args.p_record_id || args.p_elevator_id !== ELEVATOR_ID || !Array.isArray(args.p_checklist)) {
        await this.json(route, { message: 'Invalid fictional draft request.' }, 400);
        return;
      }
      const existing = this.records.find(record => record.id === args.p_record_id);
      const saved = existing || {
        ...makeRecord(),
        id: args.p_record_id,
        photos: [] as FixturePhoto[],
      };
      // This is an in-memory API contract fixture, not a substitute for the SQL transaction tests.
      Object.assign(saved, args.p_values, {
        elevator_id: args.p_elevator_id,
        technician_id: USER_ID,
        checklist: args.p_checklist.map(item => ({ ...item, service_record_id: args.p_record_id })),
      });
      if (!existing) this.records.push(saved);
      await this.json(route, saved);
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      let rows: unknown[] | undefined;
      if (table === 'profiles') rows = [fixtureProfile];
      if (table === 'elevators') rows = [fixtureElevator];
      if (table === 'service_records') rows = requestedId ? (selectedRecord ? [selectedRecord] : []) : this.records;
      if (table === 'service_checklist_items') rows = this.record.checklist;
      if (table === 'elevator_visit_entries') rows = [fixtureVisit];
      if (table === 'service_photos') rows = this.records.flatMap(record => record.photos).filter(photo => !requestedId || photo.id === requestedId);
      if (['claims', 'service_order_technicians', 'service_orders', 'user_signatures'].includes(table)) rows = [];
      if (rows) {
        await this.json(route, single ? rows[0] ?? null : rows, 200, rows.length);
        return;
      }
    }

    if (['PATCH', 'POST', 'DELETE'].includes(method)) {
      const body = request.postData() ? request.postDataJSON() as CapturedWrite['body'] : null;
      if (table === 'service_photos' && method === 'POST' && body && !Array.isArray(body)) {
        const record = this.records.find(value => value.id === body.service_record_id);
        const storagePath = String(body.storage_path || '');
        if (!record || !this.uploadedObjects.has(`service-photos/${storagePath}`)) {
          await this.json(route, { message: 'The fixture requires an uploaded file and an existing draft.' }, 400);
          return;
        }
        const photo: FixturePhoto = {
          id: `80000000-0000-4000-8000-${String(record.photos.length + 1).padStart(12, '0')}`,
          service_record_id: record.id,
          storage_path: storagePath,
          photo_type: String(body.photo_type),
          created_at: TIMESTAMP,
        };
        record.photos.push(photo);
        this.captureWrite(route);
        await this.json(route, single ? photo : [photo]);
        return;
      }
      if (['service_records', 'service_checklist_items', 'audit_logs'].includes(table)) {
        this.writes.push({ table, method, body });
        if (table === 'service_records' && method === 'PATCH') {
          if (this.failNextSave) {
            this.failNextSave = false;
            await this.json(route, { code: 'TEST_SAVE_FAILURE', message: 'No se pudo guardar la prueba. Reintentá.', details: null, hint: null }, 503);
            return;
          }
          if (!selectedRecord) {
            await this.json(route, { message: 'Fictional draft does not exist.' }, 404);
            return;
          }
          Object.assign(selectedRecord, body);
          await this.json(route, single ? selectedRecord : [selectedRecord]);
          return;
        }
        if (table === 'service_checklist_items' && method === 'DELETE') {
          this.record.checklist = [];
          await this.json(route, null, 204);
          return;
        }
        if (table === 'service_checklist_items' && method === 'POST' && Array.isArray(body)) {
          this.record.checklist = body;
          await this.json(route, null, 204);
          return;
        }
        if (table === 'audit_logs' && method === 'POST') {
          await this.json(route, null, 204);
          return;
        }
      }
    }

    this.unexpectedRequests.push(`${method} ${url.pathname}`);
    await this.json(route, { message: 'Missing fictional response: this request was not sent to a real service.' }, 501);
  }
}

function fictionalSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + 86_400;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  // Syntactically valid for the SDK, intentionally unsigned and never accepted by a server.
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: USER_ID, aud: 'authenticated', role: 'authenticated', exp: expiresAt, iss: `${FICTIONAL_API}/auth/v1` })}.fictional-signature`;
  return { access_token: accessToken, refresh_token: 'fictional-refresh-token', token_type: 'bearer', expires_in: 86_400, expires_at: expiresAt, user: fixtureUser };
}

export const test = base.extend<{ backend: FictionalBackend }>({
  backend: [async ({ context, baseURL }, use) => {
    expect(baseURL, 'These tests may only run against the fixed local Vite server.').toBe(LOCAL_ORIGIN);
    const backend = new FictionalBackend();
    await context.exposeBinding('__sicomObserveFixtureUpload', async (_source, data: { url: string; files: { type: string; bytes: number[] }[] }) => {
      const url = new URL(data.url);
      if (url.origin !== FICTIONAL_API || !url.pathname.startsWith('/storage/v1/object/service-photos/')) {
        throw new Error('Only the fictional photo upload may be observed.');
      }
      const file = data.files[0];
      if (data.files.length !== 1 || !file?.bytes.length) throw new Error('The actual browser FormData must contain one nonempty file.');
      backend.observedUploadBodies.set(decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length)), {
        bytes: Buffer.from(file.bytes),
        contentType: file.type,
      });
    });
    await context.route('**/*', route => backend.handle(route));
    await context.routeWebSocket('**/*', async websocket => {
      const url = new URL(websocket.url());
      if (url.origin === 'ws://127.0.0.1:4173') {
        websocket.connectToServer(); // Local Vite development connection only.
      } else {
        backend.unexpectedRequests.push(`WEBSOCKET ${url.origin}${url.pathname}`);
        await websocket.close({ code: 1008, reason: 'External connections are blocked in fixture tests.' });
      }
    });
    await context.addInitScript(({ origin, api, session }) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem('sb-example-auth-token', JSON.stringify(session));
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
        if (url.origin === api && url.pathname.startsWith('/storage/v1/object/service-photos/')
          && init?.method?.toUpperCase() === 'POST' && init.body instanceof FormData) {
          const files: { type: string; bytes: number[] }[] = [];
          for (const entry of init.body.values()) {
            if (typeof entry !== 'string') files.push({ type: entry.type, bytes: Array.from(new Uint8Array(await entry.arrayBuffer())) });
          }
          const observe = (window as unknown as {
            __sicomObserveFixtureUpload: (data: { url: string; files: { type: string; bytes: number[] }[] }) => Promise<void>;
          }).__sicomObserveFixtureUpload;
          await observe({ url: url.href, files });
        }
        return originalFetch(input, init);
      };
    }, { origin: LOCAL_ORIGIN, api: FICTIONAL_API, session: fictionalSession() });
    await use(backend);
    expect(backend.unexpectedRequests, 'All external requests must be fictional and explicitly intercepted.').toEqual([]);
  }, { auto: true }],
});

export async function activate(locator: Locator, isMobile: boolean) {
  if (isMobile) await locator.tap();
  else await locator.click();
}

export async function openMenu(page: Page, isMobile: boolean) {
  if (isMobile) {
    await activate(page.getByRole('button', { name: 'Abrir menú', exact: true }), true);
    await expect(page.getByTestId('sicom-sidebar')).toBeInViewport();
  } else {
    await expect(page.getByRole('button', { name: 'Abrir menú', exact: true })).toBeHidden();
  }
}

export async function assertNoHorizontalOverflow(page: Page) {
  const widths = await page.evaluate(() => {
    const main = document.querySelector('main');
    return {
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      main: main ? { client: main.clientWidth, scroll: main.scrollWidth, left: main.scrollLeft } : null,
    };
  });
  expect(widths.document).toBeLessThanOrEqual(widths.viewport + 1);
  expect(widths.main).not.toBeNull();
  expect(widths.main!.scroll).toBeLessThanOrEqual(widths.main!.client + 1);
  expect(widths.main!.left).toBe(0);
}

export async function assertPhoneContext(page: Page, isMobile: boolean) {
  const actualWidth = await page.evaluate(() => window.innerWidth);
  if (isMobile) {
    expect(actualWidth).toBeLessThanOrEqual(430);
    expect(actualWidth).toBe(page.viewportSize()!.width);
    // activate() uses locator.tap(), which requires a touch-enabled context.
    // navigator.maxTouchPoints is not a portable capability check in WebKit emulation.
  } else {
    expect(actualWidth).toBe(1440);
  }
}

export async function expectTouchTarget(locator: Locator, page: Page) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toBeInViewport();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
}


export { expect };
