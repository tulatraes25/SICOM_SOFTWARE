import {
  test, expect, activate, assertNoHorizontalOverflow,
  USER_ID, ELEVATOR_ID, DATE, TIMESTAMP, fixtureElevator, fixtureProfile,
  type FictionalBackend,
} from './fixtures/technician';

const ORDER_ID = '70000000-0000-4000-8000-000000000001';
const CLAIM_ID = '80000000-0000-4000-8000-000000000001';
const PROGRESS_ID = '90000000-0000-4000-8000-000000000001';
const CLAIM_SUBJECT = 'Reclamo ficticio para verificar la atención desde el celular';

type Progress = {
  id: string; service_order_id: string; technician_id: string;
  note: string; progress_type: string; created_at: string; edited_at?: string;
  tech: { full_name: string };
};
type Draft = { note: string; progress_type: string; updated_at: string };
type Event = {
  id: string; event_type: string; created_at: string;
  performer: { full_name: string }; details: { notes?: string };
};

/** State lives only in the test process. Every API request is intercepted before network access. */
function installWorkflows(backend: FictionalBackend) {
  const state = {
    claim: {
      id: CLAIM_ID, status: 'open', assigned_to: null as string | null,
      subject: CLAIM_SUBJECT, description: 'Descripción ficticia de un problema de puerta.',
      priority: 'normal', channel: 'phone', category: 'door_problem',
      claim_date: DATE, received_at: TIMESTAMP, resolution_summary: null as string | null,
      building: fixtureElevator.building, elevator: fixtureElevator,
      client: { name: 'Cliente Ficticio' }, service_case: { case_number: 18, numbering_mode: 'test' },
    },
    order: {
      id: ORDER_ID, status: 'assigned', subject: 'Orden ficticia de verificación de puertas',
      priority: 'normal', order_type: 'other', open_to_all: false,
      work_requested: 'Verificar los cierres y documentar los trabajos realizados.',
      completion_summary: null as string | null,
      scheduled_date: DATE, scheduled_time: null,
      elevator_id: ELEVATOR_ID, building: fixtureElevator.building, elevator: fixtureElevator,
      client: { name: 'Cliente Ficticio' }, service_case: { case_number: 28, numbering_mode: 'test' },
      technicians: [{ technician: fixtureProfile, is_lead: true, assigned_at: TIMESTAMP }],
      created_at: TIMESTAMP,
    },
    progress: [] as Progress[],
    draft: null as Draft | null,
    events: [] as Event[],
    calls: [] as { name: string; body: Record<string, unknown> }[],
    failNextResolution: false,
    failNextCompletion: false,
  };

  const event = (event_type: string, notes?: string) => state.events.push({
    id: `event-${state.events.length + 1}`, event_type, created_at: TIMESTAMP,
    performer: { full_name: fixtureProfile.full_name }, details: notes ? { notes } : {},
  });
  const rpcNames = [
    'take_open_claim', 'start_claim_work', 'resolve_claim', 'start_service_order_with_visit',
    'save_service_order_progress_draft', 'add_service_order_progress',
    'edit_service_order_progress', 'complete_service_order_with_visit',
  ];

  backend.addHandler(async (route, url) => {
    const request = route.request();
    const method = request.method();
    const table = url.pathname.replace('/rest/v1/', '');
    const single = (request.headers().accept || '').includes('application/vnd.pgrst.object+json');

    if (method === 'GET' || method === 'HEAD') {
      let rows: unknown[] | undefined;
      if (table === 'claims') {
        const matches = ['id', 'status', 'assigned_to'].every(key => {
          const filter = url.searchParams.get(key);
          return !filter?.startsWith('eq.') || String(state.claim[key as keyof typeof state.claim]) === filter.slice(3);
        });
        rows = matches ? [state.claim] : [];
      }
      if (table === 'service_orders') rows = [state.order];
      if (table === 'service_order_progress') rows = state.progress;
      if (table === 'service_order_progress_drafts') rows = state.draft ? [state.draft] : [];
      if (table === 'service_order_events') rows = state.events;
      if (table === 'work_evidence_photos') rows = [];
      if (rows) {
        await backend.json(route, single ? rows[0] ?? null : rows, 200, rows.length);
        return true;
      }
    }

    const rpc = table.replace('rpc/', '');
    if (method !== 'POST' || !table.startsWith('rpc/') || !rpcNames.includes(rpc)) return false;
    const captured = backend.captureWrite(route);
    const body = captured.body && !Array.isArray(captured.body) ? captured.body : {};
    state.calls.push({ name: rpc, body });

    if (rpc === 'take_open_claim') {
      state.claim.assigned_to = USER_ID;
      state.claim.status = 'assigned';
    }
    if (rpc === 'start_claim_work') state.claim.status = 'in_progress';
    if (rpc === 'resolve_claim') {
      if (state.failNextResolution) {
        state.failNextResolution = false;
        await backend.json(route, { error: 'No se pudo guardar la resolución ficticia. Reintentá.' });
        return true;
      }
      state.claim.status = 'resolved';
      state.claim.resolution_summary = String(body.p_resolution);
    }
    if (rpc === 'start_service_order_with_visit') {
      state.order.status = 'in_progress';
      event('order_started');
    }
    if (rpc === 'save_service_order_progress_draft') {
      state.draft = { note: String(body.p_note), progress_type: String(body.p_progress_type), updated_at: TIMESTAMP };
    }
    if (rpc === 'add_service_order_progress') {
      state.progress.push({
        id: PROGRESS_ID, service_order_id: ORDER_ID, technician_id: USER_ID,
        note: String(body.p_note), progress_type: String(body.p_progress_type),
        created_at: TIMESTAMP, tech: { full_name: fixtureProfile.full_name },
      });
      state.draft = null;
      event('progress_added');
    }
    if (rpc === 'edit_service_order_progress') {
      const current = state.progress.find(item => item.id === body.p_progress_id);
      if (!current || current.note !== body.p_expected_note || current.progress_type !== body.p_expected_type) {
        await backend.json(route, { error: 'El avance ficticio cambió. Volvé a cargarlo.' });
        return true;
      }
      current.note = String(body.p_note);
      current.progress_type = String(body.p_progress_type);
      current.edited_at = TIMESTAMP;
      event('progress_edited');
    }
    if (rpc === 'complete_service_order_with_visit') {
      if (state.failNextCompletion) {
        state.failNextCompletion = false;
        await backend.json(route, { error: 'No se pudo completar la orden ficticia. Reintentá.' });
        return true;
      }
      state.order.status = 'completed';
      state.order.completion_summary = String(body.p_summary);
      event('order_completed', state.order.completion_summary);
    }
    await backend.json(route, { success: true });
    return true;
  });
  return state;
}

test('una orden permite iniciar, guardar borrador, retomar, enviar, corregir y completar', async ({ page, isMobile, backend }) => {
  const workflow = installWorkflows(backend);
  await page.goto('/tecnico/ordenes');
  await activate(page.getByRole('link', { name: 'Comenzar trabajo', exact: true }), isMobile);
  await expect(page).toHaveURL(new RegExp(`/tecnico/ordenes/${ORDER_ID}$`));
  await activate(page.getByRole('button', { name: 'Comenzar trabajo', exact: true }), isMobile);
  await expect(page.getByRole('button', { name: 'Registrar Avance', exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);

  await activate(page.getByRole('button', { name: 'Registrar Avance', exact: true }), isMobile);
  let editor = page.getByRole('dialog', { name: 'Registrar avance y borrador' });
  const draftText = 'Borrador ficticio: revisar el cierre antes de enviar el informe.';
  await editor.getByLabel('Tipo de avance').selectOption('diagnostic');
  await editor.getByRole('textbox', { name: 'Descripción de avance' }).fill(draftText);
  await activate(editor.getByRole('button', { name: 'Guardar borrador', exact: true }), isMobile);
  await expect(editor.getByRole('status')).toContainText('Borrador guardado');
  expect(workflow.draft).toMatchObject({ note: draftText, progress_type: 'diagnostic' });
  expect(workflow.progress).toHaveLength(0);
  await activate(editor.getByRole('button', { name: 'Volver', exact: true }), isMobile);
  await page.reload();

  await activate(page.getByRole('button', { name: 'Registrar Avance', exact: true }), isMobile);
  editor = page.getByRole('dialog', { name: 'Registrar avance y borrador' });
  await expect(editor.getByRole('textbox', { name: 'Descripción de avance' })).toHaveValue(draftText);
  await expect(editor.getByLabel('Tipo de avance')).toHaveValue('diagnostic');
  const publishedText = 'Se verificó y ajustó el cierre de la puerta en la prueba.';
  await editor.getByRole('textbox', { name: 'Descripción de avance' }).fill(publishedText);
  await editor.getByLabel('Tipo de avance').selectOption('completion_note');
  await activate(editor.getByRole('button', { name: 'Enviar avance', exact: true }), isMobile);
  await expect(editor).toBeHidden();
  await expect(page.getByText(publishedText, { exact: true })).toBeVisible();
  expect(workflow.draft).toBeNull();
  expect(workflow.progress).toHaveLength(1);

  await activate(page.getByRole('button', { name: 'Editar avance', exact: true }), isMobile);
  const correction = page.getByRole('dialog', { name: 'Editar avance enviado' });
  await expect(correction.getByRole('textbox', { name: 'Descripción corregida' })).toHaveValue(publishedText);
  const correctedText = 'Se verificaron ambos cierres y se ajustó la puerta en la prueba.';
  await correction.getByRole('textbox', { name: 'Descripción corregida' }).fill(correctedText);
  await activate(correction.getByRole('button', { name: 'Guardar corrección', exact: true }), isMobile);
  await expect(correction).toBeHidden();
  await expect(page.getByText(correctedText, { exact: true })).toBeVisible();
  expect(workflow.calls.find(call => call.name === 'edit_service_order_progress')?.body).toEqual({
    p_progress_id: PROGRESS_ID, p_expected_note: publishedText, p_expected_type: 'completion_note',
    p_note: correctedText, p_progress_type: 'completion_note',
  });
  await assertNoHorizontalOverflow(page);

  await activate(page.getByRole('button', { name: 'Completar', exact: true }), isMobile);
  const completion = page.getByRole('dialog', { name: 'Completar orden de servicio' });
  await expect(completion.getByRole('textbox', { name: 'Resumen del trabajo realizado' })).toHaveValue(correctedText);
  await activate(completion.getByRole('button', { name: 'Confirmar finalización', exact: true }), isMobile);
  await expect(completion).toBeHidden();
  await expect(page.getByText('Completado', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Completado', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar Avance', exact: true })).toHaveCount(0);
  expect(workflow.order.completion_summary).toBe(correctedText);
  expect(workflow.calls.map(call => call.name)).toEqual([
    'start_service_order_with_visit', 'save_service_order_progress_draft',
    'add_service_order_progress', 'edit_service_order_progress', 'complete_service_order_with_visit',
  ]);
  expect(workflow.calls[0].body).toEqual({ p_order_id: ORDER_ID });
  expect(workflow.calls[1].body).toEqual({ p_order_id: ORDER_ID, p_note: draftText, p_progress_type: 'diagnostic' });
  expect(workflow.calls[2].body).toEqual({ p_order_id: ORDER_ID, p_note: publishedText, p_progress_type: 'completion_note' });
  expect(workflow.calls[4].body).toEqual({ p_order_id: ORDER_ID, p_summary: correctedText });
  await assertNoHorizontalOverflow(page);
});

test('una finalización fallida conserva el resumen y permite reintentar en el mismo diálogo', async ({ page, isMobile, backend }) => {
  const workflow = installWorkflows(backend);
  workflow.order.status = 'in_progress';
  workflow.failNextCompletion = true;
  await page.goto(`/tecnico/ordenes/${ORDER_ID}`);
  await activate(page.getByRole('button', { name: 'Completar', exact: true }), isMobile);
  const dialog = page.getByRole('dialog', { name: 'Completar orden de servicio' });
  const summary = 'Resumen ficticio que debe conservarse después de un fallo.';
  const field = dialog.getByRole('textbox', { name: 'Resumen del trabajo realizado' });
  await field.fill(summary);
  await activate(dialog.getByRole('button', { name: 'Confirmar finalización' }), isMobile);
  await expect(dialog.getByRole('alert')).toContainText('No se pudo completar la orden ficticia');
  await expect(field).toHaveValue(summary);
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  expect(workflow.order.status).toBe('in_progress');
  await assertNoHorizontalOverflow(page);

  await activate(dialog.getByRole('button', { name: 'Confirmar finalización' }), isMobile);
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Completado', { exact: true })).toBeVisible();
  expect(workflow.order.completion_summary).toBe(summary);
  expect(workflow.calls).toEqual([
    { name: 'complete_service_order_with_visit', body: { p_order_id: ORDER_ID, p_summary: summary } },
    { name: 'complete_service_order_with_visit', body: { p_order_id: ORDER_ID, p_summary: summary } },
  ]);
});

test('un reclamo disponible se toma, se atiende y se resuelve conservando el texto si falla', async ({ page, isMobile, backend }) => {
  const workflow = installWorkflows(backend);
  await page.goto('/tecnico/reclamos');
  const takeClaim = page.getByRole('button', { name: 'Tomar reclamo', exact: true });
  // Navigation can finish while auth and claims are still loading. Measure the
  // rendered list only once its actionable fixture record is actually visible.
  await expect(takeClaim).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await activate(takeClaim, isMobile);
  await expect(page.getByRole('button', { name: 'Comenzar atención', exact: true })).toBeVisible();
  await activate(page.getByRole('link', { name: `Ver reclamo: ${CLAIM_SUBJECT}`, exact: true }), isMobile);
  await expect(page).toHaveURL(new RegExp(`/tecnico/reclamos/${CLAIM_ID}$`));
  page.once('dialog', dialog => dialog.accept());
  await activate(page.getByRole('button', { name: 'Iniciar atención', exact: true }), isMobile);
  await expect(page.getByText('En atención', { exact: true })).toBeVisible();
  await activate(page.getByRole('button', { name: 'Resolver', exact: true }), isMobile);
  const dialog = page.getByRole('dialog', { name: 'Resolver Reclamo' });
  const field = dialog.getByRole('textbox', { name: 'Resumen de resolución' });
  const resolution = 'Resolución ficticia: se verificó el cierre y se informó el resultado.';
  await field.fill(resolution);
  workflow.failNextResolution = true;
  await activate(dialog.getByRole('button', { name: 'Resolver', exact: true }), isMobile);
  await expect(dialog.getByRole('alert')).toContainText('No se pudo guardar la resolución ficticia');
  await expect(field).toHaveValue(resolution);
  expect(workflow.claim.status).toBe('in_progress');
  await assertNoHorizontalOverflow(page);

  await activate(dialog.getByRole('button', { name: 'Resolver', exact: true }), isMobile);
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Resuelto', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(resolution, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resolver', exact: true })).toHaveCount(0);
  expect(workflow.claim.assigned_to).toBe(USER_ID);
  expect(workflow.calls).toEqual([
    { name: 'take_open_claim', body: { p_claim_id: CLAIM_ID } },
    { name: 'start_claim_work', body: { p_claim_id: CLAIM_ID } },
    { name: 'resolve_claim', body: { p_claim_id: CLAIM_ID, p_resolution: resolution } },
    { name: 'resolve_claim', body: { p_claim_id: CLAIM_ID, p_resolution: resolution } },
  ]);
  const back = isMobile
    ? page.getByRole('link', { name: 'Volver a mis reclamos', exact: true })
    : page.getByRole('button', { name: 'Volver', exact: true });
  await activate(back, isMobile);
  await expect(page).toHaveURL(/\/tecnico\/reclamos$/);
  await expect(page.getByRole('link', { name: 'Agregar fotos / Ver', exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
});

test('la guardia registra un aviso, recupera el borrador y reintenta sin duplicar la solicitud', async ({ page, isMobile, backend }) => {
  const workflow = installWorkflows(backend);
  const writes: Record<string, unknown>[] = [];
  const description = 'La puerta se detiene en planta baja.';
  let simulateOutage = true;
  backend.addHandler(async (route, url) => {
    if (url.pathname === '/rest/v1/buildings') {
      if (simulateOutage) {
        await backend.json(route, { message: 'Falla de carga simulada' }, 400);
        return true;
      }
      await backend.json(route, [{ ...fixtureElevator.building,
        elevators: [{ id: ELEVATOR_ID, code: fixtureElevator.code }], claims: [],
      }]);
      return true;
    }
    if (url.pathname !== '/rest/v1/rpc/register_technician_claim') return false;
    const { body } = backend.captureWrite(route);
    if (!body || Array.isArray(body)) throw new Error('Solicitud inválida');
    writes.push(body);
    Object.assign(workflow.claim, {
      status: 'in_progress', assigned_to: USER_ID, subject: body.p_subject,
      description: body.p_description, channel: body.p_channel, claim_time: body.p_claim_time,
    });
    if (writes.length === 1) await backend.json(route, { message: 'Respuesta perdida' }, 400);
    else await backend.json(route, { claim_id: CLAIM_ID });
    return true;
  });
  await page.goto('/tecnico/reclamos');
  await activate(page.getByRole('main').getByRole('link', { name: 'Nuevo reclamo' }), isMobile);
  await expect(page).toHaveURL(/\/tecnico\/reclamos\/nuevo$/);
  await expect(page.getByText(/No se pudieron cargar los edificios/)).toBeVisible();
  simulateOutage = false;
  await activate(page.getByRole('button', { name: 'Reintentar' }), isMobile);
  await page.getByRole('searchbox').fill('mirador');
  await activate(page.getByRole('button', { name: /Edificio de Prueba Mirador/ }), isMobile);
  await page.getByRole('combobox', { name: 'Ascensor' }).selectOption(ELEVATOR_ID);
  await page.getByLabel('Asunto *').fill('Puerta de ingreso');
  await page.getByLabel('Descripción *').fill(description);
  await assertNoHorizontalOverflow(page);
  const submit = page.getByRole('button', { name: 'Guardar e iniciar atención' });
  await activate(submit, isMobile);
  await expect(page.getByText(/No se pudo confirmar el guardado/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Descripción *')).toHaveValue(description);
  await expect(page.getByRole('combobox', { name: 'Ascensor' })).toHaveValue(ELEVATOR_ID);
  await activate(submit, isMobile);
  await expect(page).toHaveURL(new RegExp('/tecnico/reclamos/' + CLAIM_ID + '$'));
  await expect(page.getByText('En atención', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resolver', exact: true })).toBeVisible();
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({
    p_request_id: expect.any(String), p_building_id: fixtureElevator.building_id,
    p_elevator_id: ELEVATOR_ID, p_channel: 'whatsapp', p_description: description,
  });
  expect(writes[1]).toEqual(writes[0]);
  await page.goto('/tecnico/reclamos/nuevo');
  await expect(page.getByLabel('Descripción *')).toHaveValue('');
});
