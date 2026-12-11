import { supabase } from '@/config/supabase';

export const WORK_EVIDENCE_BUCKET = 'work-evidence';
export const WORK_EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export type WorkEntityType = 'claim' | 'service_order';
export type WorkPhotoStage = 'before' | 'during' | 'after';

export interface WorkEvidencePhoto {
  id: string;
  entity_type: WorkEntityType;
  claim_id: string | null;
  service_order_id: string | null;
  stage: WorkPhotoStage;
  caption: string;
  storage_path: string;
  file_size: number;
  uploaded_by: string;
  uploaded_at: string;
  uploaded_user?: { full_name: string } | null;
}

export async function validateWorkJpeg(file: File): Promise<void> {
  if (file.size === 0 || file.size > WORK_EVIDENCE_MAX_BYTES) {
    throw new Error('La fotografía debe tener contenido y pesar hasta 10 MB.');
  }
  if (!/\.jpe?g$/i.test(file.name) || file.type !== 'image/jpeg') {
    throw new Error('Elegí una fotografía JPG o JPEG.');
  }
  const first = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  if (first.length !== 3 || first[0] !== 0xff || first[1] !== 0xd8 || first[2] !== 0xff) {
    throw new Error('El archivo no tiene una cabecera JPEG válida.');
  }
}

export async function listWorkPhotos(entityType: WorkEntityType, entityId: string): Promise<WorkEvidencePhoto[]> {
  const foreignKey = entityType === 'claim' ? 'claim_id' : 'service_order_id';
  const { data, error } = await supabase.from('work_evidence_photos')
    .select('*, uploaded_user:profiles!work_evidence_photos_uploaded_by_fkey(full_name)')
    .eq(foreignKey, entityId)
    .order('uploaded_at', { ascending: true });
  if (error) throw error;
  return (data || []) as WorkEvidencePhoto[];
}

export async function getWorkPhotoUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(WORK_EVIDENCE_BUCKET)
    .createSignedUrl(storagePath, 1800);
  if (error || !data?.signedUrl) throw error || new Error('No se pudo abrir la fotografía.');
  return data.signedUrl;
}

export async function uploadWorkPhoto(input: {
  entityType: WorkEntityType;
  entityId: string;
  file: File;
  stage: WorkPhotoStage;
  caption?: string;
}): Promise<WorkEvidencePhoto> {
  await validateWorkJpeg(input.file);
  const caption = (input.caption || '').trim();
  if (caption.length > 500) throw new Error('La descripción no puede superar 500 caracteres.');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Iniciá sesión para adjuntar fotografías.');

  const photoId = crypto.randomUUID();
  const path = `${input.entityType}/${input.entityId}/${user.id}/${photoId}.jpg`;
  const bucket = supabase.storage.from(WORK_EVIDENCE_BUCKET);
  const { error: uploadError } = await bucket.upload(path, input.file, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (uploadError) throw new Error('No se pudo subir la fotografía: ' + uploadError.message);

  try {
    const { data, error } = await supabase.rpc('register_work_evidence_photo', {
      p_id: photoId,
      p_entity_type: input.entityType,
      p_entity_id: input.entityId,
      p_stage: input.stage,
      p_caption: caption,
    });
    if (error) throw error;
    if (!data?.id) throw new Error('El servidor no confirmó la fotografía.');
    return data as WorkEvidencePhoto;
  } catch (err) {
    // If a retry/connection loss happened after commit, do not remove a registered photo.
    const { data: recovered } = await supabase.from('work_evidence_photos')
      .select('*').eq('id', photoId).maybeSingle();
    if (recovered) return recovered as WorkEvidencePhoto;
    const { error: cleanupError } = await bucket.remove([path]);
    if (cleanupError) {
      throw new Error('La fotografía no pudo registrarse y la limpieza automática falló. Avisá a administración. ' + cleanupError.message);
    }
    throw err;
  }
}
