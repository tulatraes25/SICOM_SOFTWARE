import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import WorkEvidencePanel from './WorkEvidencePanel';

const mock = vi.hoisted(() => ({
  list: vi.fn(),
  signedUrl: vi.fn(),
  upload: vi.fn(),
}));

vi.mock('@/services/workEvidence.service', () => ({
  listWorkPhotos: (...args: unknown[]) => mock.list(...args),
  getWorkPhotoUrl: (...args: unknown[]) => mock.signedUrl(...args),
  uploadWorkPhoto: (...args: unknown[]) => mock.upload(...args),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mock.list.mockResolvedValue([]);
  mock.upload.mockResolvedValue({ id: 'photo-1' });
});
afterEach(() => { cleanup(); });

describe('Fotografías de técnicos en celulares', () => {
  it('muestra acciones claras para cámara y galería y permite elegir etapa', async () => {
    render(<WorkEvidencePanel entityType="claim" entityId="claim-1" canUpload />);
    expect(screen.getByRole('button', { name: /tomar foto con cámara/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /elegir de galería/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Foto desde la cámara')).toHaveAttribute('capture', 'environment');
    expect(screen.getByLabelText('Foto desde la galería')).not.toHaveAttribute('capture');
    fireEvent.change(screen.getByRole('combobox', { name: /etapa de la fotografía/i }), { target: { value: 'after' } });
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'foto.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Foto desde la galería'), { target: { files: [file] } });
    expect(screen.getByText(/foto seleccionada: foto.jpg/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /agregar fotografía/i }));
    await waitFor(() => expect(mock.upload).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'claim', entityId: 'claim-1', file, stage: 'after' }),
    ));
    expect(await screen.findByText('Fotografía incorporada al trabajo.')).toBeInTheDocument();
  });

  it('no muestra la carga a quien no tiene permiso y explica la razón', async () => {
    render(<WorkEvidencePanel entityType="service_order" entityId="order-1" canUpload={false}
      uploadUnavailableMessage="Para agregar fotos, primero participá en esta orden." />);
    expect(screen.queryByRole('button', { name: /tomar foto con cámara/i })).not.toBeInTheDocument();
    expect(screen.getByText('Para agregar fotos, primero participá en esta orden.')).toBeInTheDocument();
  });

  it('conserva fotos y el autor cuando el trabajo ya no admite nuevas imágenes', async () => {
    mock.list.mockResolvedValue([{ id: 'photo-1', stage: 'during', caption: 'Se revisó la puerta',
      storage_path: 'service_order/x/photo.jpg', uploaded_at: '2026-12-11T14:00:00Z',
      uploaded_user: { full_name: 'Técnico de prueba' } }]);
    mock.signedUrl.mockResolvedValue('https://example.com/private-signed.jpg');
    render(<WorkEvidencePanel entityType="service_order" entityId="order-1" canUpload={false} />);
    expect(await screen.findByText('Se revisó la puerta')).toBeInTheDocument();
    expect(screen.getByText(/Técnico de prueba/)).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/private-signed.jpg');
  });
});
