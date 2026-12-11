import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Images, ImagePlus, Loader2, RefreshCcw } from 'lucide-react';
import {
  getWorkPhotoUrl, listWorkPhotos, uploadWorkPhoto,
  type WorkEntityType, type WorkEvidencePhoto, type WorkPhotoStage,
} from '@/services/workEvidence.service';

interface Props {
  entityType: WorkEntityType;
  entityId: string;
  canUpload: boolean;
  uploadUnavailableMessage?: string;
}

const LABELS: Record<WorkPhotoStage, string> = {
  before: 'Antes del trabajo', during: 'Durante el trabajo', after: 'Después del trabajo',
};

/**
 * Evidence is linked to the claim/order rather than a technician account. It is
 * immutable after registration. Only authorized staff can view signed images.
 */
export default function WorkEvidencePanel({ entityType, entityId, canUpload, uploadUnavailableMessage }: Props) {
  const [photos, setPhotos] = useState<WorkEvidencePhoto[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [stage, setStage] = useState<WorkPhotoStage>('during');
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listWorkPhotos(entityType, entityId);
      setPhotos(items);
      const next: Record<string, string> = {};
      const results = await Promise.allSettled(items.map(photo => getWorkPhotoUrl(photo.storage_path)));
      results.forEach((item, idx) => { if (item.status === 'fulfilled') next[items[idx]!.id] = item.value; });
      setUrls(next);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron mostrar las fotografías.');
    } finally {
      setLoading(false);
    }
  }, [entityId, entityType]);

  useEffect(() => { void refresh(); }, [refresh]);

  const upload = async () => {
    if (!canUpload || !file || uploading) return;
    setUploading(true);
    setError('');
    setSuccess('');
    try {
      await uploadWorkPhoto({ entityType, entityId, file, stage, caption });
      setFile(null); setCaption('');
      await refresh();
      setSuccess('Fotografía incorporada al trabajo.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo subir la fotografía.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <section id={`work-evidence-${entityType}-${entityId}`} className="rounded-xl border bg-white p-4 space-y-3" aria-label="Fotografías del trabajo">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold text-gray-900"><Camera size={18} /> Fotografías del trabajo ({photos.length})</h3>
        <button type="button" onClick={() => void refresh()} aria-label="Actualizar fotografías" className="rounded-lg p-2 hover:bg-gray-100"><RefreshCcw size={16} /></button>
      </div>
      <p className="text-xs text-gray-600">Registrá las imágenes de cada etapa. Cada archivo conserva fecha y autor. Las fotografías adjuntas no se pueden reemplazar ni eliminar desde el trabajo.</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-green-50 p-2 text-sm text-green-700">{success}</p>}
      {canUpload && (
        <div className="grid gap-3 rounded-lg border bg-gray-50 p-3">
          <label className="text-sm font-medium">Etapa del trabajo
            <select aria-label="Etapa de la fotografía" value={stage} onChange={event => setStage(event.target.value as WorkPhotoStage)} className="mt-1 block w-full rounded-lg border p-3">
              {Object.entries(LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input ref={cameraInputRef} type="file" accept="image/*,.heic,.heif" capture="environment"
              aria-label="Foto desde la cámara" className="sr-only" tabIndex={-1}
              onChange={event => { setFile(event.target.files?.[0] || null); event.currentTarget.value = ''; }} />
            <button type="button" onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-semibold text-white">
              <Camera size={18} /> Tomar foto con cámara
            </button>
            <input ref={galleryInputRef} type="file" accept="image/*,.heic,.heif"
              aria-label="Foto desde la galería" className="sr-only" tabIndex={-1}
              onChange={event => { setFile(event.target.files?.[0] || null); event.currentTarget.value = ''; }} />
            <button type="button" onClick={() => galleryInputRef.current?.click()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-lg border-2 border-primary bg-white px-4 py-3 font-semibold text-primary">
              <Images size={18} /> Elegir de galería
            </button>
          </div>
          {file && <p role="status" className="break-words text-sm font-medium text-gray-700">Foto seleccionada: {file.name}</p>}
          <label className="text-sm font-medium">Detalle de la intervención (opcional)
            <textarea value={caption} onChange={event => setCaption(event.target.value)} maxLength={500} rows={2} aria-label="Descripción de la fotografía" placeholder="Describí lo que se observa..." className="mt-1 block w-full rounded-lg border p-2" />
          </label>
          <button type="button" onClick={() => void upload()} disabled={!file || uploading} className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50">
            {uploading ? <Loader2 size={17} className="animate-spin" /> : <ImagePlus size={17} />}
            {uploading ? 'Subiendo fotografía...' : 'Agregar fotografía'}
          </button>
          <p className="text-xs text-gray-500">Cámara o galería. Se convierte a JPG cuando el celular lo permite, hasta 10 MB luego de convertir.</p>
        </div>
      )}
      {!canUpload && <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{uploadUnavailableMessage || 'La carga no está disponible para este usuario o el trabajo ya está cerrado. Podés consultar las fotografías existentes.'}</p>}
      {loading ? <p role="status" className="text-gray-500">Cargando fotos...</p> : photos.length === 0 ? (
        <p className="text-sm text-gray-500">Todavía no hay fotografías en este trabajo.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map(photo => (
            <div key={photo.id} className="overflow-hidden rounded-lg border bg-gray-50">
              {urls[photo.id] ? <a href={urls[photo.id]} target="_blank" rel="noreferrer" aria-label="Abrir fotografía">
                <img loading="lazy" src={urls[photo.id]} alt={photo.caption || LABELS[photo.stage]} className="h-44 w-full object-cover" />
              </a> : <div className="flex h-44 items-center justify-center text-gray-500">Sin vista previa</div>}
              <div className="space-y-1 p-3">
                <p className="font-medium text-sm">{LABELS[photo.stage]}</p>
                {photo.caption && <p className="text-sm text-gray-700">{photo.caption}</p>}
                <p className="text-xs text-gray-500">{photo.uploaded_user?.full_name || 'Personal autorizado'} · {new Date(photo.uploaded_at).toLocaleString('es-AR')}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
