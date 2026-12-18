import { useState, useRef, useEffect } from 'react';
import { Upload, X, Image as ImageIcon, AlertCircle, Check } from 'lucide-react';
import { supabase } from '@/config/supabase';
import { buildServicePhotoPath, BUCKET_NAME } from '@/lib/storagePaths';
import type { ServicePhoto } from '@/types/database';

interface ServicePhotoUploadProps {
  serviceRecordId: string;
  serviceStatus?: string;
  photos: ServicePhoto[];
  onPhotosChange: (photos: ServicePhoto[]) => void;
  readOnly?: boolean;
}

const ALLOWED_MIME = 'image/jpeg';
const MAX_SIZE = 10 * 1024 * 1024;
const MAX_PHOTOS = 10;

function isJpegFile(file: File): boolean {
  if (file.type === ALLOWED_MIME) return true;
  const name = file.name.toLowerCase();
  return name.endsWith('.jpg') || name.endsWith('.jpeg');
}

export default function ServicePhotoUpload({
  serviceRecordId,
  serviceStatus = 'draft',
  photos,
  onPhotosChange,
  readOnly = false,
}: ServicePhotoUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [selectedPreview, setSelectedPreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canEdit = serviceStatus === 'draft' || serviceStatus === 'rejected';
  const remainingSlots = MAX_PHOTOS - photos.length;

  useEffect(() => {
    loadPhotoUrls();
  }, [photos]);

  const loadPhotoUrls = async () => {
    const urls: Record<string, string> = {};
    for (const photo of photos) {
      if (photo.storage_path) {
        const { data } = await supabase.storage
          .from(BUCKET_NAME)
          .createSignedUrl(photo.storage_path, 3600);
        if (data?.signedUrl) {
          urls[photo.id] = data.signedUrl;
        }
      }
    }
    setPhotoUrls(urls);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (!canEdit) {
      setError('Este mantenimiento ya no permite agregar fotografías');
      return;
    }

    setError('');
    setSuccess('');
    setUploading(true);

    const filesArray = Array.from(files);

    // Validar MIME y tamaño
    const validFiles: File[] = [];
    let rejectedCount = 0;
    let oversizedCount = 0;

    for (const file of filesArray) {
      if (!isJpegFile(file)) {
        rejectedCount++;
        continue;
      }
      if (file.size > MAX_SIZE) {
        oversizedCount++;
        continue;
      }
      validFiles.push(file);
    }

    // Limitar por slots disponibles
    const filesToUpload = validFiles.slice(0, remainingSlots);
    const skippedSlots = validFiles.length - filesToUpload.length;

    // Construir mensajes
    const messages: string[] = [];
    if (rejectedCount > 0) {
      messages.push(`${rejectedCount} archivo(s) rechazado(s) porque no eran JPG/JPEG`);
    }
    if (oversizedCount > 0) {
      messages.push(`${oversizedCount} archivo(s) superan 10 MB`);
    }
    if (skippedSlots > 0) {
      messages.push(`Solo se agregaron ${filesToUpload.length} fotos (límite: ${MAX_PHOTOS})`);
    }

    if (messages.length > 0) {
      setError(messages.join('. ') + '.');
    }

    if (filesToUpload.length === 0) {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadProgress({ current: 0, total: filesToUpload.length });
    const newPhotos: ServicePhoto[] = [];

    for (let i = 0; i < filesToUpload.length; i++) {
      const file = filesToUpload[i];
      setUploadProgress({ current: i + 1, total: filesToUpload.length });

      const storagePath = buildServicePhotoPath(serviceRecordId, 'jpg');

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(storagePath, file, { contentType: 'image/jpeg' });

      if (uploadError) {
        console.error('[ServicePhotoUpload] Storage error:', uploadError);
        setError(`No se pudo subir ${file.name}: ${uploadError.message}`);
        continue;
      }

      const { data, error: insertError } = await supabase
        .from('service_photos')
        .insert({
          service_record_id: serviceRecordId,
          storage_path: storagePath,
          photo_type: 'general',
        })
        .select()
        .single();

      if (insertError) {
        console.error('[ServicePhotoUpload] Insert error:', insertError);
        await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
        setError(`No se pudo registrar ${file.name}`);
        continue;
      }

      newPhotos.push(data);
    }

    setUploadProgress(null);

    if (newPhotos.length > 0) {
      onPhotosChange([...photos, ...newPhotos]);
      setSuccess(`${newPhotos.length} fotografía(s) cargada(s) correctamente`);
      setTimeout(() => setSuccess(''), 3000);
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDelete = async (photoId: string) => {
    if (!confirm('¿Eliminar esta foto?')) return;
    try {
      const { data } = await supabase.from('service_photos').select('storage_path').eq('id', photoId).single();
      if (data?.storage_path) {
        await supabase.storage.from(BUCKET_NAME).remove([data.storage_path]);
      }
      await supabase.from('service_photos').delete().eq('id', photoId);
      onPhotosChange(photos.filter(p => p.id !== photoId));
    } catch (err) {
      console.error('Error:', err);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-medium text-gray-700">Fotos ({photos.length}/{MAX_PHOTOS})</h4>
      </div>

      {!canEdit && !readOnly && (
        <div className="flex items-center gap-2 p-2 bg-gray-100 rounded text-sm text-gray-600">
          <AlertCircle size={14} /> Este mantenimiento ya no permite agregar fotografías.
        </div>
      )}

      {error && (
        <div className="p-2 bg-danger/10 border border-danger/30 rounded text-danger text-sm flex items-center gap-2">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      {success && (
        <div className="p-2 bg-success/10 border border-success/30 rounded text-success text-sm flex items-center gap-2">
          <Check size={14} /> {success}
        </div>
      )}

      {uploadProgress && (
        <div className="p-2 bg-info/10 border border-info/30 rounded text-info text-sm">
          Subiendo {uploadProgress.current} de {uploadProgress.total}...
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {photos.map((photo) => (
          <div key={photo.id} className="relative group">
            <button type="button" aria-label={`Ver fotografía ${photo.photo_type}`} className="block w-full aspect-square bg-gray-100 rounded-lg overflow-hidden cursor-pointer" disabled={!photoUrls[photo.id]} onClick={() => setSelectedPreview(photoUrls[photo.id] || null)}>
              {photoUrls[photo.id] ? (
                <img src={photoUrls[photo.id]} alt={photo.photo_type} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center"><ImageIcon size={24} className="text-gray-400" /></div>
              )}
            </button>
            {canEdit && !readOnly && (
              <button type="button" aria-label={`Eliminar fotografía ${photo.photo_type}`} onClick={() => handleDelete(photo.id)} className="absolute top-1 right-1 min-h-11 min-w-11 inline-flex items-center justify-center bg-danger text-white rounded-full shadow-sm">
                <X size={18} />
              </button>
            )}
            <p className="text-xs text-gray-500 mt-1 truncate">{photo.photo_type}</p>
          </div>
        ))}

        {canEdit && !readOnly && remainingSlots > 0 && (
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading}
            className="aspect-square border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center text-gray-500 hover:border-primary hover:text-primary transition-colors disabled:opacity-50">
            {uploading ? <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /> : <><Upload size={20} /><span className="text-xs mt-1">Agregar</span></>}
          </button>
        )}
      </div>

      <input ref={fileInputRef} type="file" accept="image/jpeg,.jpg,.jpeg" multiple onChange={handleFilesSelected} className="hidden" />

      {selectedPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setSelectedPreview(null)}>
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={selectedPreview} alt="Vista previa" className="max-w-full max-h-[85vh] object-contain rounded-lg" />
            <button type="button" aria-label="Cerrar vista previa" onClick={() => setSelectedPreview(null)} className="absolute top-2 right-2 min-h-11 min-w-11 inline-flex items-center justify-center bg-white rounded-full shadow-lg"><X size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
