'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, X } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { compressImage } from '@/lib/image';
import { getSupabaseClient } from '@/lib/supabase';
import { useToast } from '@/components/ToastProvider';

const MAX_PHOTOS = 5;

interface SelectedPhoto {
  id: string;
  blob: Blob;
  previewUrl: string;
}

interface AddDocumentModalProps {
  open: boolean;
  userId: string;
  onClose: () => void;
  onCreated: () => void;
}

export function AddDocumentModal({
  open,
  userId,
  onClose,
  onCreated,
}: AddDocumentModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadStep, setUploadStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    previewUrlsRef.current = photos.map((p) => p.previewUrl);
  }, [photos]);

  useEffect(() => {
    if (!open) {
      previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      setName('');
      setPhotos([]);
      setErrorMsg(null);
      setUploadStep(0);
      setCompressing(false);
      setSaving(false);
    }
  }, [open]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const incoming = Array.from(fileList);
    const remainingSlots = MAX_PHOTOS - photos.length;

    if (remainingSlots <= 0 || incoming.length > remainingSlots) {
      setErrorMsg(`Maximum ${MAX_PHOTOS} photos per document.`);
      if (remainingSlots <= 0) return;
    } else {
      setErrorMsg(null);
    }

    const toProcess = incoming.slice(0, remainingSlots);
    setCompressing(true);

    try {
      const processed: SelectedPhoto[] = [];
      for (const file of toProcess) {
        const compressed = await compressImage(file);
        processed.push({
          id: crypto.randomUUID(),
          blob: compressed.blob,
          previewUrl: compressed.previewUrl,
        });
      }
      setPhotos((prev) => [...prev, ...processed]);
    } catch {
      setErrorMsg('Failed to process one or more selected images.');
    } finally {
      setCompressing(false);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const removePhoto = (id: string) => {
    setErrorMsg(null);
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Document name is required.');
      return;
    }
    if (photos.length > MAX_PHOTOS) {
      setErrorMsg(`Maximum ${MAX_PHOTOS} photos per document.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setUploadStep(0);

    try {
      const supabase = getSupabaseClient();
      const { data: docData, error: docError } = await supabase
        .from('documents')
        .insert({ name: trimmed, user_id: userId })
        .select('id')
        .single();

      if (docError || !docData) {
        throw new Error(docError?.message || 'Could not create document');
      }

      const documentId = docData.id as string;

      for (let i = 0; i < photos.length; i++) {
        setUploadStep(i + 1);
        const photo = photos[i];
        const storagePath = `${userId}/${documentId}/${crypto.randomUUID()}.jpg`;

        const { error: uploadError } = await supabase.storage
          .from('documents')
          .upload(storagePath, photo.blob, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadError) {
          throw new Error(uploadError.message);
        }

        const { error: rowError } = await supabase.from('document_photos').insert({
          document_id: documentId,
          user_id: userId,
          storage_path: storagePath,
          position: i,
        });

        if (rowError) {
          throw new Error(rowError.message);
        }
      }

      showToast('Document saved', { variant: 'success' });
      onCreated();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save document.');
    } finally {
      setSaving(false);
    }
  };

  const progressPct =
    saving && photos.length > 0 ? Math.round((uploadStep / photos.length) * 100) : 0;

  return (
    <Modal open={open} onClose={onClose} title="New Document" disableClose={saving}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="doc-name" className="mb-2 block text-sm font-medium text-on-card">
            Document name <span className="text-danger">*</span>
          </label>
          <input
            id="doc-name"
            type="text"
            required
            autoFocus
            disabled={saving}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Passport, Driver License, Lease"
            className="w-full rounded-xl border border-card-border bg-card-hover px-4 py-3 text-sm text-on-card placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-on-card">Add photos</span>
            <span className="text-xs font-medium text-muted">
              {photos.length}/{MAX_PHOTOS}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={saving || compressing || photos.length >= MAX_PHOTOS}
              onClick={() => galleryInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-card-border bg-card-hover px-4 py-3 text-sm font-medium text-on-card transition hover:border-accent/40 disabled:opacity-40"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              <span>Gallery</span>
            </button>

            <button
              type="button"
              disabled={saving || compressing || photos.length >= MAX_PHOTOS}
              onClick={() => cameraInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-card-border bg-card-hover px-4 py-3 text-sm font-medium text-on-card transition hover:border-accent/40 disabled:opacity-40"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Camera</span>
            </button>
          </div>

          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />

          {compressing && (
            <p className="mt-2 text-xs text-muted">Compressing photos…</p>
          )}

          {photos.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
              {photos.map((photo, idx) => (
                <div
                  key={photo.id}
                  className="relative aspect-square overflow-hidden rounded-xl border border-card-border bg-card-hover"
                >
                  <img
                    src={photo.previewUrl}
                    alt={`Selected photo ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => removePhoto(photo.id)}
                    aria-label={`Remove photo ${idx + 1}`}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-card/85 text-on-card transition hover:bg-danger hover:text-on-silver disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {errorMsg && (
          <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
            {errorMsg}
          </p>
        )}

        {saving && photos.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted">
              <span>
                Uploading photo {uploadStep} of {photos.length}…
              </span>
              <span>{progressPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-card-hover">
              <div
                className="h-full bg-accent transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-card-border bg-card-hover px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/40 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || compressing}
            className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-silver transition hover:opacity-90 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
