import { test, expect, activate, openMenu, assertNoHorizontalOverflow, expectTouchTarget, fixtureProfile, USER_ID, TIMESTAMP, type FictionalBackend } from './fixtures/technician';
import type { MonthlyBuilding, MonthlyBuildingVisit, MonthlyVisitEvent } from '../src/services/monthlyBuildingVisits.service';

const buildings: MonthlyBuilding[] = Array.from({ length: 24 }, (_, i) => ({
  id: `50000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  name: `Edificio QA ${String(i + 1).padStart(2, '0')} — Torre de prueba`,
  address: `Calle ficticia ${i + 1}`,
  locality: 'Localidad de prueba',
}));
const lastBuilding = buildings[buildings.length - 1];
const adminProfile = { ...fixtureProfile, role: 'admin', full_name: 'Administrador de prueba' };
const otherTech = { ...fixtureProfile, id: '10000000-0000-4000-8000-000000000002', full_name: 'Otro técnico de prueba' };

function installMonthly(backend: FictionalBackend, role: 'technician' | 'admin' = 'technician') {
  const state = { visits: [] as MonthlyBuildingVisit[], events: [] as MonthlyVisitEvent[], failNextSave: false, failNextLoad: false };
  backend.addHandler(async (route, url) => {
    const method = route.request().method();
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'profiles' && method === 'GET') {
      const self = role === 'admin' ? adminProfile : fixtureProfile;
      const rows = url.searchParams.has('role') ? [self, otherTech] : [self];
      const single = (route.request().headers().accept || '').includes('application/vnd.pgrst.object+json');
      await backend.json(route, single ? rows[0] : rows);
      return true;
    }
    if (table === 'buildings' && method === 'GET') {
      if (state.failNextLoad) {
        await backend.json(route, { message: 'Error ficticio al cargar edificios' }, 400);
      } else await backend.json(route, buildings);
      return true;
    }
    if (table === 'monthly_building_visits') {
      if (method === 'GET') {
        const year = Number(url.searchParams.get('visit_year')?.replace('eq.', ''));
        const month = Number(url.searchParams.get('visit_month')?.replace('eq.', ''));
        await backend.json(route, state.visits.filter(v => v.visit_year === year && v.visit_month === month));
        return true;
      }
      if (method === 'POST' || method === 'PATCH') {
        const { body } = backend.captureWrite(route);
        if (state.failNextSave) {
          state.failNextSave = false;
          await backend.json(route, { message: 'Error ficticio al guardar visita', code: 'TEST_FAILURE' }, 503);
          return true;
        }
        if (!body || Array.isArray(body)) throw new Error('Invalid fictional visit payload');
        const existing = state.visits.find(v => v.id === url.searchParams.get('id')?.replace('eq.', ''));
        if (method === 'PATCH' && (!existing || String(existing.row_version) !== url.searchParams.get('row_version')?.replace('eq.', ''))) {
          await backend.json(route, []);
          return true;
        }
        const saved = {
          ...(existing || { id: `90000000-0000-4000-8000-${String(state.visits.length + 1).padStart(12, '0')}`, created_by: USER_ID }),
          ...body, updated_at: TIMESTAMP, row_version: (existing?.row_version || 0) + 1,
        } as MonthlyBuildingVisit;
        if (existing) state.visits.splice(state.visits.indexOf(existing), 1, saved);
        else state.visits.push(saved);
        state.events.unshift({ id: String(state.events.length + 1), actor_id: USER_ID, operation: existing ? 'updated' : 'created', before_state: existing || null, after_state: saved, created_at: TIMESTAMP });
        await backend.json(route, method === 'PATCH' ? [saved] : saved);
        return true;
      }
    }
    if (table === 'monthly_building_visit_events' && method === 'GET') {
      const id = url.searchParams.get('visit_id')?.replace('eq.', '');
      await backend.json(route, state.events.filter(e => e.after_state.id === id));
      return true;
    }
    return false;
  });
  return state;
}

const slotName = (number: 1 | 2) => `Visita ${number} de ${lastBuilding.name}`;

test('Control mensual: tocar Editar muy abajo abre inmediatamente la edición visible y permite guardar, corregir e historial', async ({ page, isMobile, backend }, testInfo) => {
  const state = installMonthly(backend);
  await page.goto('/tecnico');
  await activate(page.getByRole('link', { name: 'Control mensual de edificios', exact: true }), isMobile);
  await expect(page).toHaveURL(/\/tecnico\/control-mensual$/);
  const slot = page.getByRole('region', { name: slotName(1), exact: true });
  await expect(slot).toBeVisible();
  const date = (await page.getByLabel('Mes de la planilla').inputValue()) + '-01';
  const edit = slot.getByRole('button', { name: 'Editar', exact: true });
  // The regression was caused by the form being inserted above the entire long list.
  // The click scrolls to the last building, but the next assertion never scrolls.
  await activate(edit, isMobile);
  const form = page.getByRole('form', { name: 'Editar visita mensual' });
  await expect(form).toBeInViewport({ ratio: 0.25 });
  const modal = page.getByRole('dialog', { name: 'Editar visita mensual' });
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('heading')).toContainText(lastBuilding.name);
  if (isMobile) await expectTouchTarget(modal.getByRole('button', { name: 'Guardar visita' }), page);
  await assertNoHorizontalOverflow(page);
  await activate(modal.getByRole('checkbox', { name: 'Visita realizada' }), isMobile);
  await modal.getByLabel('Fecha de la visita').fill(date);
  await modal.getByLabel('Técnico que realizó la visita').selectOption(USER_ID);
  await modal.getByLabel('Observaciones de la visita').fill('Visita QA realizada desde teléfono.');
  await testInfo.attach('edicion-mensual-visible.png', { body: await page.screenshot(), contentType: 'image/png' });
  await activate(modal.getByRole('button', { name: 'Guardar visita' }), isMobile);
  await expect(modal).toBeHidden();
  await expect(slot.getByText(/Realizada el/)).toBeVisible();
  expect(state.visits).toHaveLength(1);
  expect(state.visits[0]).toMatchObject({ building_id: lastBuilding.id, visit_number: 1, completed: true, visit_date: date, technician_id: USER_ID, notes: 'Visita QA realizada desde teléfono.' });
  await expect(page.getByRole('region', { name: slotName(2), exact: true }).getByText('Sin visita registrada')).toBeVisible();

  await page.reload();
  await expect(slot.getByText(/Realizada el/)).toBeVisible();
  await activate(slot.getByRole('button', { name: 'Editar', exact: true }), isMobile);
  await expect(modal.getByLabel('Observaciones de la visita')).toHaveValue('Visita QA realizada desde teléfono.');
  await modal.getByLabel('Observaciones de la visita').fill('Rectificación QA.');
  await activate(modal.getByRole('checkbox', { name: 'Visita realizada' }), isMobile);
  await activate(modal.getByRole('button', { name: 'Guardar visita' }), isMobile);
  await expect(modal).toBeHidden();
  await expect(slot.getByText('Sin visita registrada')).toBeVisible();
  expect(state.visits[0]).toMatchObject({ completed: false, visit_date: null, technician_id: null, notes: 'Rectificación QA.', row_version: 2 });
  await activate(slot.getByRole('button', { name: 'Historial' }), isMobile);
  await expect(slot.getByText('Últimas modificaciones')).toBeInViewport();
  await expect(slot.getByText(/Registro editado/)).toBeVisible();
  await expect(slot.getByText(/Registro creado/)).toBeVisible();
  expect(state.events).toHaveLength(2);
});

test('Control mensual: errores de carga y guardado visibles, datos conservados y segundo intento sin duplicaciones', async ({ page, isMobile, backend }) => {
  const state = installMonthly(backend);
  state.failNextLoad = true;
  await page.goto('/tecnico/control-mensual');
  await expect(page.getByRole('alert')).toContainText('Error ficticio al cargar edificios');
  await expect(page.getByText('No hay edificios para estos filtros.')).toHaveCount(0);
  // Keep the simulated outage active until the user explicitly retries; StrictMode
  // may mount the page twice and the SDK may retry a request on its own.
  state.failNextLoad = false;
  await activate(page.getByRole('button', { name: 'Actualizar', exact: true }), isMobile);
  await expect(page.getByRole('region', { name: slotName(2), exact: true })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Buscar edificio' }).fill(lastBuilding.name);
  const slot = page.getByRole('region', { name: slotName(2), exact: true });
  const date = (await page.getByLabel('Mes de la planilla').inputValue()) + '-01';
  await activate(slot.getByRole('button', { name: 'Editar', exact: true }), isMobile);
  const modal = page.getByRole('dialog', { name: 'Editar visita mensual' });
  await activate(modal.getByRole('checkbox', { name: 'Visita realizada' }), isMobile);
  await modal.getByLabel('Fecha de la visita').fill(date);
  await modal.getByLabel('Técnico que realizó la visita').selectOption(USER_ID);
  const notes = modal.getByLabel('Observaciones de la visita');
  await notes.fill('Conservar esta observación en caso de error de conexión.');
  state.failNextSave = true;
  await activate(modal.getByRole('button', { name: 'Guardar visita' }), isMobile);
  await expect(modal.getByRole('alert')).toContainText('Error ficticio al guardar visita');
  await expect(modal.getByRole('alert')).toBeInViewport();
  await expect(notes).toHaveValue('Conservar esta observación en caso de error de conexión.');
  await expect(modal.getByLabel('Fecha de la visita')).toHaveValue(date);
  expect(state.visits).toHaveLength(0);
  await activate(modal.getByRole('button', { name: 'Guardar visita' }), isMobile);
  await expect(modal).toBeHidden();
  await expect(slot.getByText(/Realizada el/)).toBeVisible();
  expect(state.visits).toHaveLength(1);
  expect(state.visits[0].visit_number).toBe(2);
  await page.getByLabel('Filtrar por avance').selectOption('pending');
  await expect(page.getByRole('region', { name: slotName(2), exact: true })).toHaveCount(0);
  await page.getByLabel('Filtrar por avance').selectOption('visited');
  await expect(slot).toBeVisible();
});

test('Control mensual: la administradora puede editar desde el mismo menú y cancelar sin modificar registros', async ({ page, isMobile, backend }) => {
  const state = installMonthly(backend, 'admin');
  await page.goto('/tecnico/control-mensual');
  const slot = page.getByRole('region', { name: slotName(1), exact: true });
  await expect(slot).toBeVisible();
  await openMenu(page, isMobile);
  await expect(page.getByRole('link', { name: 'Clientes', exact: true })).toBeVisible();
  await activate(page.getByRole('link', { name: 'Control mensual', exact: true }), isMobile);
  await activate(slot.getByRole('button', { name: 'Editar', exact: true }), isMobile);
  const modal = page.getByRole('dialog', { name: 'Editar visita mensual' });
  await activate(modal.getByRole('checkbox', { name: 'Visita realizada' }), isMobile);
  await expect(modal.getByLabel('Técnico que realizó la visita').getByRole('option', { name: 'Otro técnico de prueba' })).toHaveCount(1);
  await activate(modal.getByRole('button', { name: 'Cancelar', exact: true }), isMobile);
  await expect(modal).toBeHidden();
  expect(state.visits).toHaveLength(0);
  await assertNoHorizontalOverflow(page);
});
