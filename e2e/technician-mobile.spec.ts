import { test, expect, activate, openMenu, assertNoHorizontalOverflow, assertPhoneContext, expectTouchTarget, RECORD_ID, ELEVATOR_ID, VISIT_ID, DATE, BUILDING_NAME, ELEVATOR_CODE } from './fixtures/technician';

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
  expect(backend.writes.filter(write => write.table === 'rpc/save_service_record_draft')).toHaveLength(1);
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
  const save = backend.writes.findIndex(write => write.table === 'rpc/save_service_record_draft');
  const submit = backend.writes.findIndex(write => write.table === 'service_records' && !Array.isArray(write.body) && write.body?.status === 'submitted');
  expect(save).toBeGreaterThanOrEqual(0);
  expect(submit).toBeGreaterThan(save);
  expect(backend.writes.some(write => write.table === 'service_checklist_items')).toBe(false);
});

test('un mantenimiento nuevo conserva datos y una foto real tras recargas y envío', async ({ page, isMobile, backend }, testInfo) => {
  // The backend persists between reloads within this test; all records and bytes are fictional.
  backend.records = [];
  await page.goto('/tecnico');
  await activate(page.getByRole('link', { name: 'Buscar ascensor por edificio', exact: true }), isMobile);
  await page.getByLabel('Nombre del edificio o código del ascensor').fill('Mirador');
  await activate(page.getByRole('button', { name: 'Buscar', exact: true }), isMobile);
  await activate(page.getByRole('button', { name: 'Cargar Mantenimiento', exact: true }), isMobile);
  await page.getByLabel('Fecha del servicio').fill(DATE);
  const second = page.getByLabel('Segundo tipo (opcional)', { exact: true });
  if (isMobile) await expectTouchTarget(second, page);
  await expect(second).toHaveValue('');
  await expect(second.locator('option[value="preventivo"]')).toHaveCount(0);
  await second.selectOption('correctivo');
  await assertNoHorizontalOverflow(page);
  await page.getByPlaceholder('Describa los trabajos realizados...').fill('Mantenimiento nuevo ficticio, creado desde el teléfono.');
  await activate(page.getByRole('button', { name: 'Observado: Estado de puertas', exact: true }), isMobile);
  await activate(page.getByRole('button', { name: 'Ver observaciones de Estado de puertas', exact: true }), isMobile);
  await page.getByRole('textbox', { name: 'Observaciones de Estado de puertas', exact: true }).fill('Nota ficticia que debe sobrevivir a una recarga.');
  await activate(page.getByRole('button', { name: 'Guardar y agregar fotos', exact: true }), isMobile);
  await expect(page).toHaveURL(/\/tecnico\/mantenimientos\/[0-9a-f-]+\/editar$/);
  expect(backend.records).toHaveLength(1);
  expect(backend.records[0]).toMatchObject({ service_type: 'preventivo', secondary_service_type: 'correctivo' });
  const savedId = backend.records[0].id;
  expect(savedId).not.toBe(RECORD_ID);
  expect(backend.records[0].status).toBe('draft');
  expect(backend.records[0].checklist).toHaveLength(13);

  await page.reload();
  await expect(second).toHaveValue('correctivo');
  await expect(page.getByLabel('Tipo de servicio', { exact: true })).toHaveValue('preventivo');
  await expect(page.getByPlaceholder('Describa los trabajos realizados...')).toHaveValue('Mantenimiento nuevo ficticio, creado desde el teléfono.');
  await expect(page.getByRole('button', { name: 'Observado: Estado de puertas', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Fotos (0/10)', exact: true })).toBeVisible();
  expect(backend.records).toHaveLength(1);

  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const drawing = canvas.getContext('2d');
    if (!drawing) throw new Error('The browser must support a canvas for the fictional image.');
    drawing.fillStyle = '#dbeafe';
    drawing.fillRect(0, 0, canvas.width, canvas.height);
    drawing.fillStyle = '#06172e';
    drawing.font = '20px sans-serif';
    drawing.fillText('FOTO QA', 30, 65);
    return Array.from(atob(canvas.toDataURL('image/jpeg').split(',')[1]), character => character.charCodeAt(0));
  });
  const selectedJpeg = Buffer.from(jpeg);
  expect(selectedJpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(selectedJpeg.length).toBeGreaterThan(100);
  const chooseFile = page.waitForEvent('filechooser');
  await activate(page.getByRole('button', { name: 'Agregar', exact: true }), isMobile);
  await (await chooseFile).setFiles({ name: 'foto-ficticia.jpg', mimeType: 'image/jpeg', buffer: selectedJpeg });
  await expect(page.getByRole('heading', { name: 'Fotos (1/10)', exact: true })).toBeVisible();
  expect(backend.records[0].photos).toHaveLength(1);
  expect(backend.records[0].photos[0].storage_path).toContain(`service-records/${savedId}/`);
  expect(backend.uploadedObjects.size).toBe(1);
  expect([...backend.uploadedObjects.values()][0].contentType).toBe('image/jpeg');
  expect([...backend.uploadedObjects.values()][0].bytes).toEqual(selectedJpeg);
  expect([...backend.observedUploadBodies.values()][0].bytes).toEqual(selectedJpeg);

  await page.reload();
  const preview = page.getByRole('button', { name: 'Ver fotografía general', exact: true });
  await expectTouchTarget(preview, page);
  await activate(preview, isMobile);
  const image = page.getByRole('img', { name: 'Vista previa', exact: true });
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty('naturalWidth', 160);
  await expect(image).toHaveJSProperty('naturalHeight', 120);
  await testInfo.attach(`mantenimiento-foto-${testInfo.project.name}.png`, {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
  await activate(page.getByRole('button', { name: 'Cerrar vista previa', exact: true }), isMobile);
  await page.getByPlaceholder('Describa los trabajos realizados...').fill('Mantenimiento ficticio terminado, con fotografía adjunta.');
  page.once('dialog', dialog => dialog.accept());
  await activate(page.getByRole('button', { name: 'Enviar a Revisión', exact: true }), isMobile);
  await expect(page).toHaveURL(/\/tecnico$/);
  expect(backend.records).toHaveLength(1);
  expect(backend.records[0].status).toBe('submitted');
  expect(backend.records[0].photos).toHaveLength(1);
  expect(backend.records[0].checklist.find(item => item.item_name === 'Estado de puertas')?.notes).toBe('Nota ficticia que debe sobrevivir a una recarga.');

  await page.reload();
  await activate(page.getByRole('button', { name: 'Filtrar por En Revisión: 1', exact: true }), isMobile);
  await activate(page.getByRole('link', { name: `Ver mantenimiento ${ELEVATOR_CODE}`, exact: true }), isMobile);
  await expect(page).toHaveURL(new RegExp(`/tecnico/mantenimientos/${savedId}$`));
  await expect(page.getByText('Preventivo + Correctivo', { exact: true })).toBeVisible();
  await expect(page.getByText('Mantenimiento ficticio terminado, con fotografía adjunta.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Fotos (1/10)', exact: true })).toBeVisible();
  await assertNoHorizontalOverflow(page);
});
