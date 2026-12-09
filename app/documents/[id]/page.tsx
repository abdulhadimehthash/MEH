'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Camera,
  Check,
  ImagePlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  FullscreenPhotoViewer,
  type ViewerPhoto,
} from '@/components/FullscreenPhotoViewer';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { compressImage } from '@/lib/image';
import { getSupabaseClient } from '@/lib/supabase';

const MAX_PHOTOS = 5;

interface PhotoItem {
  id: string;
  storagePath: string;
  position: number;
  url: string;
}

interface DocumentDetail {
  id: string;
  name: string;
  createdAt: string;
}

export default function DocumentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const documentId = params.id;

  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  const [photoToDelete, setPhotoToDelete] = useState<PhotoItem | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const loadDetail = useCallback(async () => {
    if (!session || !documentId) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { data: docData, error: docError } = await supabase
        .from('documents')
        .select('id, name, created_at')
        .eq('id', documentId)
        .single();

      if (docError || !docData) {
        throw new Error(docError?.message || 'Document not found');
      }

      const { data: photoRows, error: photoError } = await supabase
        .from('document_photos')
        .select('id, storage_path, position')
        .eq('document_id', documentId)
        .order('position', { ascending: true });

      if (photoError) {
        throw new Error(photoError.message);
      }

      const rows = photoRows ?? [];
      const paths = rows.map((r) => r.storage_path as string);
      const urlMap = new Map<string, string>();

      if (paths.length > 0) {
        const { data: signedData, error: signedError } = await supabase.storage
          .from('documents')
          .createSignedUrls(paths, 900);

        if (signedError) {
          throw new Error(signedError.message);
        }

        for (const entry of signedData ?? []) {
          if (entry.path && entry.signedUrl) {
            urlMap.set(entry.path, entry.signedUrl);
          }
        }
      }

      setDoc({
        id: docData.id as string,
        name: docData.name as string,
        createdAt: docData.created_at as string,
      });
      setNameDraft(docData.name as string);
      setPhotos(
        rows.map((r) => ({
          id: r.id as string,
          storagePath: r.storage_path as string,
          position: r.position as number,
          url: urlMap.get(r.storage_path as string) ?? '',
        }))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load document.');
    } finally {
      setLoading(false);
    }
  }, [session, documentId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || !doc) return;

    setSavingName(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('documents')
        .update({ name: trimmed })
        .eq('id', doc.id);

      if (error) throw new Error(error.message);

      setDoc((prev) => (prev ? { ...prev, name: trimmed } : prev));
      setEditingName(false);
      showToast('Document renamed', { variant: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rename failed', {
        variant: 'error',
      });
    } finally {
      setSavingName(false);
    }
  };

  const handleAddPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !user || !doc) return;

    const incoming = Array.from(fileList);
    const remaining = MAX_PHOTOS - photos.length;

    if (remaining <= 0) {
      showToast(`Maximum ${MAX_PHOTOS} photos per document.`, { variant: 'error' });
      return;
    }

    if (incoming.length > remaining) {
      showToast(`Only ${remaining} more photo(s) allowed (max ${MAX_PHOTOS}).`, {
        variant: 'error',
      });
    }

    const toUpload = incoming.slice(0, remaining);
    setUploading(true);

    try {
      const supabase = getSupabaseClient();
      const maxPos = photos.reduce((max, p) => Math.max(max, p.position), -1);

      for (let i = 0; i < toUpload.length; i++) {
        setUploadProgress(`Uploading ${i + 1} of ${toUpload.length}…`);
        const compressed = await compressImage(toUpload[i]);
        URL.revokeObjectURL(compressed.previewUrl);

        const storagePath = `${user.id}/${doc.id}/${crypto.randomUUID()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from('documents')
          .upload(storagePath, compressed.blob, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadError) throw new Error(uploadError.message);

        const { error: dbError } = await supabase.from('document_photos').insert({
          document_id: doc.id,
          user_id: user.id,
          storage_path: storagePath,
          position: maxPos + 1 + i,
        });

        if (dbError) throw new Error(dbError.message);
      }

      showToast('Photos added', { variant: 'success' });
      await loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload photos', {
        variant: 'error',
      });
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleDeletePhoto = async () => {
    if (!photoToDelete) return;
    setDeletingPhoto(true);
    const target = photoToDelete;

    try {
      const supabase = getSupabaseClient();
      const { error: storageError } = await supabase.storage
        .from('documents')
        .remove([target.storagePath]);

      if (storageError) throw new Error(storageError.message);

      const { error: dbError } = await supabase
        .from('document_photos')
        .delete()
        .eq('id', target.id);

      if (dbError) throw new Error(dbError.message);

      setPhotos((prev) => prev.filter((p) => p.id !== target.id));
      setPhotoToDelete(null);
      showToast('Photo deleted', { variant: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete photo', {
        variant: 'error',
      });
    } finally {
      setDeletingPhoto(false);
    }
  };

  const viewerPhotos: ViewerPhoto[] = photos.map((p) => ({
    id: p.id,
    url: p.url,
  }));

  return (
    <AppShell title={doc?.name ?? 'Document'}>
      <div className="space-y-4">
        {/* Back + Rename + Add photos bar inside a black card */}
        <div className="rounded-2xl border border-card-border bg-card p-4 text-on-card shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/documents"
              className="inline-flex items-center gap-2 rounded-xl border border-card-border bg-card-hover px-3.5 py-2 text-sm font-medium text-on-card transition hover:border-accent/40"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </Link>

            {doc && (
              <div className="flex items-center gap-2">
                <span className="rounded-xl border border-card-border bg-card-hover px-3 py-2 text-xs font-medium text-muted">
                  {photos.length}/{MAX_PHOTOS} photos
                </span>
                {!editingName && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(doc.name);
                      setEditingName(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-card-border bg-card-hover px-3.5 py-2 text-sm font-medium text-on-card transition hover:border-accent/40"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span>Rename</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {editingName && doc && (
            <form onSubmit={handleRename} className="mt-4 flex items-center gap-2">
              <input
                type="text"
                required
                autoFocus
                disabled={savingName}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                aria-label="Document name"
                className="min-w-0 flex-1 rounded-xl border border-card-border bg-card-hover px-3.5 py-2 text-sm text-on-card focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingName}
                aria-label="Save name"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-on-silver transition hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={savingName}
                onClick={() => setEditingName(false)}
                aria-label="Cancel rename"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-card-hover text-on-card transition hover:border-accent/40"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          )}

          {doc && photos.length < MAX_PHOTOS && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-card-border pt-4">
              <button
                type="button"
                disabled={uploading}
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-card-border bg-card-hover px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/40 disabled:opacity-50 sm:flex-none"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>Gallery</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-card-border bg-card-hover px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/40 disabled:opacity-50 sm:flex-none"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Camera</span>
              </button>
              {uploadProgress && (
                <span className="text-xs text-muted">{uploadProgress}</span>
              )}

              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void handleAddPhotos(e.target.files)}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleAddPhotos(e.target.files)}
              />
            </div>
          )}
        </div>

        {/* Content */}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-2xl border border-card-border bg-card"
              />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-card-border bg-card p-8 text-center text-on-card shadow-lg">
            <p className="text-sm text-danger">{errorMsg}</p>
            <button
              type="button"
              onClick={() => router.replace('/documents')}
              className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-silver"
            >
              Back to Documents
            </button>
          </div>
        ) : photos.length === 0 ? (
          <div className="rounded-2xl border border-card-border bg-card p-10 text-center text-on-card shadow-lg">
            <p className="text-sm text-muted">
              No photos in this document yet. Use Gallery or Camera above to add up to {MAX_PHOTOS}.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
            {photos.map((photo, idx) => (
              <div
                key={photo.id}
                className="group relative aspect-square overflow-hidden rounded-2xl border border-card-border bg-card shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => {
                    setViewerIndex(idx);
                    setViewerOpen(true);
                  }}
                  aria-label={`Open photo ${idx + 1} fullscreen`}
                  className="h-full w-full focus:outline-none"
                >
                  <img
                    src={photo.url}
                    alt={`${doc?.name ?? 'Document'} photo ${idx + 1}`}
                    className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoToDelete(photo)}
                  aria-label={`Delete photo ${idx + 1}`}
                  className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-card-border bg-card/85 text-on-card transition hover:border-danger/50 hover:text-danger md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <FullscreenPhotoViewer
        photos={viewerPhotos}
        initialIndex={viewerIndex}
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(photoToDelete)}
        title="Delete photo?"
        message="This photo will be permanently removed from this document."
        loading={deletingPhoto}
        onConfirm={() => void handleDeletePhoto()}
        onCancel={() => setPhotoToDelete(null)}
      />
    </AppShell>
  );
}
