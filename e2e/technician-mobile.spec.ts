import { test as base, expect, type Locator, type Page, type Route } from '@playwright/test';

const LOCAL_ORIGIN = 'http://127.0.0.1:4173';
const FICTIONAL_API = 'https://example.supabase.co';
const USER_ID = '10000000-0000-4000-8000-000000000001';
const ELEVATOR_ID = '20000000-0000-4000-8000-000000000001';
const RECORD_ID = '30000000-0000-4000-8000-000000000001';
const VISIT_ID = '40000000-0000-4000-8000-000000000001';
const DATE = '2026-12-01';
const TIMESTAMP = `${DATE}T12:00:00Z`;
const BUILDING_NAME = 'Edificio de Prueba Mirador del Lago — Torre Norte';
const ELEVATOR_CODE = 'QA-ASC-001';

const fixtureUser = {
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

const fixtureProfile = {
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

const fixtureElevator = {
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

interface ChecklistRow {
  id?: string;
  service_record_id: string;
  item_name: string;
  status: string;
  notes: string;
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
    photos: [],
    created_at: TIMESTAMP,
    updated_at: TIMESTAMP,
  };
}

const fixtureVisit = {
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

type CapturedWrite = { table: string; method: string; body: Record<string, unknown> | ChecklistRow[] | null };

class FictionalBackend {
  record = makeRecord();
  writes: CapturedWrite[] = [];
  unexpectedRequests: string[] = [];
  failNextSave = false;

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

    const table = url.pathname.replace('/rest/v1/', '');
    const single = (request.headers().accept || '').includes('application/vnd.pgrst.object+json');
    const method = request.method();

    if (method === 'GET' || method === 'HEAD') {
      let rows: unknown[] | undefined;
      if (table === 'profiles') rows = [fixtureProfile];
      if (table === 'elevators') rows = [fixtureElevator];
      if (table === 'service_records') rows = [this.record];
      if (table === 'service_checklist_items') rows = this.record.checklist;
      if (table === 'elevator_visit_entries') rows = [fixtureVisit];
      if (['claims', 'service_order_technicians', 'service_orders', 'user_signatures', 'service_photos'].includes(table)) rows = [];
      if (rows) {
        await this.json(route, single ? rows[0] ?? null : rows, 200, rows.length);
        return;
      }
    }

    if (['PATCH', 'POST', 'DELETE'].includes(method)) {
      const body = request.postData() ? request.postDataJSON() as CapturedWrite['body'] : null;
      if (['service_records', 'service_checklist_items', 'audit_logs'].includes(table)) {
        this.writes.push({ table, method, body });
        if (table === 'service_records' && method === 'PATCH') {
          if (this.failNextSave) {
            this.failNextSave = false;
            await this.json(route, { code: 'TEST_SAVE_FAILURE', message: 'No se pudo guardar la prueba. Reintentá.', details: null, hint: null }, 503);
            return;
          }
          Object.assign(this.record, body);
          await this.json(route, single ? this.record : [this.record]);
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

const test = base.extend<{ backend: FictionalBackend }>({
  backend: [async ({ context, baseURL }, use) => {
    expect(baseURL, 'These tests may only run against the fixed local Vite server.').toBe(LOCAL_ORIGIN);
    const backend = new FictionalBackend();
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
    await context.addInitScript(({ origin, session }) => {
      if (window.location.origin === origin) localStorage.setItem('sb-example-auth-token', JSON.stringify(session));
    }, { origin: LOCAL_ORIGIN, session: fictionalSession() });
    await use(backend);
    expect(backend.unexpectedRequests, 'All external requests must be fictional and explicitly intercepted.').toEqual([]);
  }, { auto: true }],
});

async function activate(locator: Locator, isMobile: boolean) {
  if (isMobile) await locator.tap();
  else await locator.click();
}

async function openMenu(page: Page, isMobile: boolean) {
  if (isMobile) {
    await activate(page.getByRole('button', { name: 'Abrir menú', exact: true }), true);
    await expect(page.getByTestId('sicom-sidebar')).toBeInViewport();
  } else {
    await expect(page.getByRole('button', { name: 'Abrir menú', exact: true })).toBeHidden();
  }
}

async function assertNoHorizontalOverflow(page: Page) {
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

async function assertPhoneContext(page: Page, isMobile: boolean) {
  const actual = await page.evaluate(() => ({ width: window.innerWidth, touchPoints: navigator.maxTouchPoints }));
  if (isMobile) {
    expect(actual.width).toBeLessThanOrEqual(430);
    expect(actual.touchPoints).toBeGreaterThan(0);
  } else {
    expect(actual.width).toBe(1440);
  }
}

async function expectTouchTarget(locator: Locator, page: Page) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toBeInViewport();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
}

test('menú, logo y vuelta al inicio funcionan con controles visibles', async ({ page, isMobile }) => {
  await page.goto('/tecnico');
  await expect(page.getByRole('heading', { name: 'Panel del Técnico' })).toBeVisible();
  await expect(page.getByRole('link', { name: `Continuar borrador ${ELEVATOR_CODE}`, exact: true })).toBeVisible();
  await assertPhoneContext(page, isMobile);
  await assertNoHorizontalOverflow(page);
  await openMenu(page, isMobile);
  await activate(page.getByRole('link', { name: 'S SICOM', exact: true }), isMobile);
  if (isMobile) await expect(page.getByTestId('sicom-sidebar')).not.toBeInViewport();
  await openMenu(page, isMobile);
  await activate(page.getByRole('link', { name: 'Mis Visitas', exact: true }), isMobile);
  await expect(page).toHaveURL(/\/tecnico\/visitas$/);
  if (isMobile) {
    await expect(page.getByTestId('sicom-sidebar')).not.toBeInViewport();
    await activate(page.getByRole('link', { name: 'Volver al inicio', exact: true }), true);
  } else {
    await activate(page.getByRole('link', { name: 'Dashboard', exact: true }), false);
  }
  await expect(page).toHaveURL(/\/tecnico$/);
});

test('un borrador se abre, se edita y permite volver sin usar el navegador', async ({ page, isMobile }) => {
  await page.goto('/tecnico');
  await activate(page.getByRole('link', { name: `Continuar borrador ${ELEVATOR_CODE}`, exact: true }), isMobile);
  await expect(page.getByRole('heading', { name: 'Detalle de Mantenimiento' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await activate(page.getByRole('button', { name: 'Editar', exact: true }), isMobile);
  await expect(page).toHaveURL(new RegExp(`/tecnico/mantenimientos/${RECORD_ID}/editar$`));
  await expect(page.getByLabel('Fecha del servicio')).toHaveValue(DATE);
  await page.getByRole('button', { name: 'Guardar Borrador', exact: true }).scrollIntoViewIfNeeded();
  if (isMobile) {
    const back = page.getByRole('link', { name: 'Volver al mantenimiento', exact: true });
    await expect(back).toBeInViewport();
    await activate(back, true);
  } else {
    await activate(page.getByRole('button', { name: 'Volver al mantenimiento', exact: true }), false);
  }
  await expect(page).toHaveURL(new RegExp(`/tecnico/mantenimientos/${RECORD_ID}$`));
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
});

test('se busca por edificio y se abre un mantenimiento nuevo en la misma pantalla', async ({ page, isMobile }) => {
  await page.goto('/tecnico');
  await activate(page.getByRole('link', { name: 'Buscar ascensor por edificio', exact: true }), isMobile);
  await page.getByLabel('Nombre del edificio o código del ascensor').fill('Mirador');
  await activate(page.getByRole('button', { name: 'Buscar', exact: true }), isMobile);
  await expect(page.getByRole('heading', { name: BUILDING_NAME, exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await activate(page.getByRole('button', { name: 'Cargar Mantenimiento', exact: true }), isMobile);
  await expect(page).toHaveURL(new RegExp(`/tecnico/ascensores/${ELEVATOR_ID}/mantenimiento/nuevo$`));
  await expect(page.getByLabel('Tipo de servicio')).toBeVisible();
  await assertNoHorizontalOverflow(page);
  if (isMobile) await activate(page.getByRole('link', { name: 'Volver a buscar ascensores', exact: true }), true);
  else await activate(page.getByRole('button', { name: 'Volver a buscar ascensores', exact: true }), false);
  await expect(page).toHaveURL(/\/tecnico\/ascensores$/);
});

test('checklist y observaciones se pueden tocar sin controles recortados', async ({ page, isMobile }) => {
  await page.goto(`/tecnico/mantenimientos/${RECORD_ID}/editar`);
  const observed = page.getByRole('button', { name: 'Observado: Estado de puertas', exact: true });
  await expectTouchTarget(observed, page);
  await activate(observed, isMobile);
  await expect(observed).toHaveAttribute('aria-pressed', 'true');
  const longItem = page.getByRole('button', { name: 'No aplica: Estado de máquina de tracción y cables', exact: true });
  await expectTouchTarget(longItem, page);
  await activate(longItem, isMobile);
  await expect(longItem).toHaveAttribute('aria-pressed', 'true');
  const notes = page.getByRole('button', { name: 'Ver observaciones de Estado de puertas', exact: true });
  await expectTouchTarget(notes, page);
  await activate(notes, isMobile);
  await page.getByRole('textbox', { name: 'Observaciones de Estado de puertas', exact: true }).fill('Nota ficticia escrita desde pantalla móvil.');
  await assertNoHorizontalOverflow(page);
  const back = isMobile
    ? page.getByRole('link', { name: 'Volver al mantenimiento', exact: true })
    : page.getByRole('button', { name: 'Volver al mantenimiento', exact: true });
  await activate(back, isMobile);
  await activate(page.getByRole('button', { name: 'Ver observaciones de Estado de puertas', exact: true }), isMobile);
  const savedNotes = page.getByRole('textbox', { name: 'Observaciones de Estado de puertas', exact: true });
  await expect(savedNotes).toHaveValue('Observación ficticia guardada para comprobar la lectura.');
  await expect(savedNotes).toHaveAttribute('readonly');
});

test('la acción Ver visita se ve sin desplazar horizontalmente y abre el detalle', async ({ page, isMobile }, testInfo) => {
  await page.goto('/tecnico/visitas');
  const openVisit = page.getByRole('link', { name: 'Ver visita N.º 7', exact: true });
  await expectTouchTarget(openVisit, page);
  await assertNoHorizontalOverflow(page);
  await testInfo.attach(`visitas-${testInfo.project.name}.png`, {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
  await activate(openVisit, isMobile);
  await expect(page).toHaveURL(new RegExp(`/tecnico/visitas/${VISIT_ID}$`));
  await expect(page.getByRole('heading', { name: 'Información del Asiento', exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
  if (isMobile) await activate(page.getByRole('link', { name: 'Volver a mis visitas', exact: true }), true);
  else await activate(page.getByRole('button', { name: 'Volver a Mis Visitas', exact: true }), false);
  await expect(page).toHaveURL(/\/tecnico\/visitas$/);
});

test('Mi firma conserva el menú técnico y permite seguir trabajando', async ({ page, isMobile }) => {
  await page.goto('/tecnico');
  await expect(page.getByRole('heading', { name: 'Panel del Técnico' })).toBeVisible();
  await openMenu(page, isMobile);
  await activate(page.getByRole('link', { name: 'Mi firma', exact: true }), isMobile);
  await expect(page.getByText('No tenés firmas cargadas')).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await openMenu(page, isMobile);
  await expect(page.getByRole('link', { name: 'Usuarios', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Mis Órdenes', exact: true })).toBeVisible();
  await activate(page.getByRole('link', { name: 'Mis Mantenimientos', exact: true }), isMobile);
  await expect(page).toHaveURL(/\/tecnico\/mantenimientos$/);
  await expect(page.getByRole('heading', { name: 'Panel del Técnico' })).toBeVisible();
});

test('un fallo al guardar mantiene el formulario y presenta el error a la vista', async ({ page, isMobile, backend }) => {
  await page.goto(`/tecnico/mantenimientos/${RECORD_ID}/editar`);
  const description = page.getByPlaceholder('Describa los trabajos realizados...');
  await description.fill('Trabajo ficticio que debe conservarse si falla la conexión.');
  backend.failNextSave = true;
  await activate(page.getByRole('button', { name: 'Guardar Borrador', exact: true }), isMobile);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('No se pudo guardar la prueba. Reintentá.');
  await expect(alert).toBeInViewport();
  await expect(page).toHaveURL(new RegExp(`/tecnico/mantenimientos/${RECORD_ID}/editar$`));
  await expect(description).toHaveValue('Trabajo ficticio que debe conservarse si falla la conexión.');
  await expect(page.getByRole('button', { name: 'Guardar Borrador', exact: true })).toBeEnabled();
  expect(backend.writes.filter(write => write.table === 'service_records')).toHaveLength(1);
  await assertNoHorizontalOverflow(page);
});

test('enviar a revisión guarda antes los cambios y el checklist en el backend ficticio', async ({ page, isMobile, backend }) => {
  await page.goto(`/tecnico/mantenimientos/${RECORD_ID}/editar`);
  await page.getByPlaceholder('Describa los trabajos realizados...').fill('Último cambio ficticio antes del envío.');
  await activate(page.getByRole('button', { name: 'Observado: Estado de puertas', exact: true }), isMobile);
  page.once('dialog', dialog => dialog.accept());
  await activate(page.getByRole('button', { name: 'Enviar a Revisión', exact: true }), isMobile);
  await expect(page).toHaveURL(/\/tecnico$/);
  expect(backend.record.description).toBe('Último cambio ficticio antes del envío.');
  expect(backend.record.checklist.find(item => item.item_name === 'Estado de puertas')?.status).toBe('needs_attention');
  expect(backend.record.status).toBe('submitted');
  const save = backend.writes.findIndex(write => write.table === 'service_records' && write.method === 'PATCH' && !Array.isArray(write.body) && write.body?.description);
  const checklist = backend.writes.findIndex(write => write.table === 'service_checklist_items' && write.method === 'POST');
  const submit = backend.writes.findIndex(write => write.table === 'service_records' && !Array.isArray(write.body) && write.body?.status === 'submitted');
  expect(save).toBeGreaterThanOrEqual(0);
  expect(checklist).toBeGreaterThan(save);
  expect(submit).toBeGreaterThan(checklist);
});
