'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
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
import type { ViewerPhoto } from '@/components/FullscreenPhotoViewer';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { getCachedSignedUrls } from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const FullscreenPhotoViewer = dynamic(
  () =>
    import('@/components/FullscreenPhotoViewer').then(
      (m) => m.FullscreenPhotoViewer
    ),
  { ssr: false }
);

const ConfirmDialog = dynamic(
  () => import('@/components/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

const MAX_PHOTOS = 5;

interface PhotoItem {
  id: string;
  storagePath: string;
  thumbPath: string | null;
  position: number;
  thumbUrl: string;
  fullUrl: string;
}

interface DocumentDetail {
  id: string;
  name: string;
  createdAt: string;
}

function DocumentDetailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const documentId = searchParams.get('id') ?? '';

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
    if (!session) return;
    if (!documentId) {
      setErrorMsg('Missing document ID.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const [docRes, photoRes] = await Promise.all([
        supabase
          .from('documents')
          .select('id, name, created_at')
          .eq('id', documentId)
          .single(),
        supabase
          .from('document_photos')
          .select('id, storage_path, thumb_path, position')
          .eq('document_id', documentId)
          .order('position', { ascending: true }),
      ]);

      if (docRes.error || !docRes.data) {
        throw new Error(docRes.error?.message || 'Document not found');
      }

      if (photoRes.error) {
        throw new Error(photoRes.error.message);
      }

      const rows = photoRes.data ?? [];
      const thumbPaths = rows.map(
        (r) => (r.thumb_path as string | null) || (r.storage_path as string)
      );
      const urlMap = await getCachedSignedUrls(thumbPaths);

      setDoc({
        id: docRes.data.id as string,
        name: docRes.data.name as string,
        createdAt: docRes.data.created_at as string,
      });
      setNameDraft(docRes.data.name as string);
      setPhotos(
        rows.map((r) => {
          const thumbKey =
            (r.thumb_path as string | null) || (r.storage_path as string);
          return {
            id: r.id as string,
            storagePath: r.storage_path as string,
            thumbPath: (r.thumb_path as string | null) ?? null,
            position: r.position as number,
            thumbUrl: urlMap.get(thumbKey) ?? '',
            fullUrl: r.thumb_path ? '' : urlMap.get(thumbKey) ?? '',
          };
        })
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

  const handleOpenViewer = async (idx: number) => {
    setViewerIndex(idx);
    setViewerOpen(true);

    // Fetch full-resolution signed URLs only when opening the fullscreen viewer
    const missingFullPaths = photos
      .filter((p) => !p.fullUrl)
      .map((p) => p.storagePath);

    if (missingFullPaths.length > 0) {
      const fullUrlMap = await getCachedSignedUrls(missingFullPaths);
      setPhotos((prev) =>
        prev.map((p) => ({
          ...p,
          fullUrl: p.fullUrl || fullUrlMap.get(p.storagePath) || p.thumbUrl,
        }))
      );
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || !doc) return;

    const previousName = doc.name;
    setDoc((prev) => (prev ? { ...prev, name: trimmed } : prev));
    setEditingName(false);
    setSavingName(true);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('documents')
        .update({ name: trimmed })
        .eq('id', doc.id);

      if (error) throw new Error(error.message);
      showToast('Document renamed', { variant: 'success' });
    } catch (err) {
      setDoc((prev) => (prev ? { ...prev, name: previousName } : prev));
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
      const [{ compressImage }, supabase] = await Promise.all([
        import('@/lib/image'),
        Promise.resolve(getSupabaseClient()),
      ]);
      const maxPos = photos.reduce((max, p) => Math.max(max, p.position), -1);

      for (let i = 0; i < toUpload.length; i++) {
        setUploadProgress(`Uploading ${i + 1} of ${toUpload.length}…`);
        const compressed = await compressImage(toUpload[i]);
        URL.revokeObjectURL(compressed.previewUrl);

        const fileUuid = crypto.randomUUID();
        const storagePath = `${user.id}/${doc.id}/${fileUuid}.jpg`;
        const thumbPath = `${user.id}/${doc.id}/${fileUuid}_thumb.jpg`;

        const [fullUpload, thumbUpload] = await Promise.all([
          supabase.storage.from('documents').upload(storagePath, compressed.fullBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          }),
          supabase.storage.from('documents').upload(thumbPath, compressed.thumbBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          }),
        ]);

        if (fullUpload.error) throw new Error(fullUpload.error.message);
        if (thumbUpload.error) throw new Error(thumbUpload.error.message);

        const { error: dbError } = await supabase.from('document_photos').insert({
          document_id: doc.id,
          user_id: user.id,
          storage_path: storagePath,
          thumb_path: thumbPath,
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
    const prevPhotos = photos;

    // Optimistic delete
    setPhotos((prev) => prev.filter((p) => p.id !== target.id));
    setPhotoToDelete(null);

    try {
      const supabase = getSupabaseClient();
      const pathsToRemove = [target.storagePath];
      if (target.thumbPath) pathsToRemove.push(target.thumbPath);

      const { error: storageError } = await supabase.storage
        .from('documents')
        .remove(pathsToRemove);

      if (storageError) throw new Error(storageError.message);

      const { error: dbError } = await supabase
        .from('document_photos')
        .delete()
        .eq('id', target.id);

      if (dbError) throw new Error(dbError.message);

      showToast('Photo deleted', { variant: 'success' });
    } catch (err) {
      setPhotos(prevPhotos);
      showToast(err instanceof Error ? err.message : 'Failed to delete photo', {
        variant: 'error',
      });
    } finally {
      setDeletingPhoto(false);
    }
  };

  const viewerPhotos: ViewerPhoto[] = photos.map((p) => ({
    id: p.id,
    url: p.fullUrl || p.thumbUrl,
  }));

  return (
    <AppShell title={doc?.name ?? 'Document'}>
      <div className="space-y-4">
        {/* Back + Rename + Add photos bar inside a dark card */}
        <div className="rounded-2xl border border-card-border bg-card p-4 text-on-card shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/documents"
              className="inline-flex items-center gap-2 rounded-xl border border-card-border bg-raised px-3.5 py-2 text-sm font-medium text-on-card transition hover:border-accent/50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </Link>

            {doc && (
              <div className="flex items-center gap-2">
                <span className="rounded-xl border border-card-border bg-raised px-3 py-2 text-xs font-medium text-muted">
                  {photos.length}/{MAX_PHOTOS} photos
                </span>
                {!editingName && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(doc.name);
                      setEditingName(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-card-border bg-raised px-3.5 py-2 text-sm font-medium text-on-card transition hover:border-accent/50"
                  >
                    <Pencil className="h-4 w-4 text-accent" aria-hidden="true" />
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
                className="min-w-0 flex-1 rounded-xl border border-card-border bg-raised px-3.5 py-2 text-sm text-on-card focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingName}
                aria-label="Save name"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-on-lime transition hover:bg-accent-hover disabled:opacity-50"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={savingName}
                onClick={() => setEditingName(false)}
                aria-label="Cancel rename"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-on-card transition hover:border-accent/50"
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
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/50 disabled:opacity-50 sm:flex-none"
              >
                <ImagePlus className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Gallery</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/50 disabled:opacity-50 sm:flex-none"
              >
                <Camera className="h-4 w-4 text-accent" aria-hidden="true" />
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
              className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-lime hover:bg-accent-hover"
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
                  onClick={() => void handleOpenViewer(idx)}
                  aria-label={`Open photo ${idx + 1} fullscreen`}
                  className="h-full w-full focus:outline-none"
                >
                  <img
                    src={photo.thumbUrl}
                    alt={`${doc?.name ?? 'Document'} photo ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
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

      {viewerOpen && (
        <FullscreenPhotoViewer
          photos={viewerPhotos}
          initialIndex={viewerIndex}
          open={viewerOpen}
          onClose={() => setViewerOpen(false)}
        />
      )}

      {photoToDelete && (
        <ConfirmDialog
          open={Boolean(photoToDelete)}
          title="Delete photo?"
          message="This photo will be permanently removed from this document."
          loading={deletingPhoto}
          onConfirm={() => void handleDeletePhoto()}
          onCancel={() => setPhotoToDelete(null)}
        />
      )}
    </AppShell>
  );
}

export default function DocumentViewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-4">
          <div className="h-16 w-48 animate-pulse rounded-2xl border border-card-border bg-card" />
        </div>
      }
    >
      <DocumentDetailContent />
    </Suspense>
  );
}
