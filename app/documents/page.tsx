'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { FileText, Image as ImageIcon, RefreshCw, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SwipeToDeleteCard } from '@/components/SwipeToDeleteCard';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import {
  getCachedSignedUrls,
  readCache,
  writeCache,
  type CachedDocumentItem,
  type CachedPhotoRow,
} from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const AddDocumentModal = dynamic(
  () => import('@/components/AddDocumentModal').then((m) => m.AddDocumentModal),
  { ssr: false }
);

const ConfirmDialog = dynamic(
  () => import('@/components/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

interface DocumentRow {
  id: string;
  name: string;
  created_at: string;
  document_photos: CachedPhotoRow[];
}

export default function DocumentsPage() {
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const initialCache = readCache<CachedDocumentItem[]>('documents');
  const [documents, setDocuments] = useState<CachedDocumentItem[]>(
    initialCache ?? []
  );
  const [loading, setLoading] = useState(!initialCache);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CachedDocumentItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async () => {
    if (!session) return;
    if (!readCache<CachedDocumentItem[]>('documents')) {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('documents')
        .select(
          'id, name, created_at, document_photos(id, storage_path, thumb_path, position)'
        )
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        throw new Error(error.message);
      }

      const rows = (data ?? []) as DocumentRow[];
      const thumbPaths: string[] = [];
      const docThumbMap = new Map<string, string>();

      for (const row of rows) {
        const sortedPhotos = [...(row.document_photos ?? [])].sort(
          (a, b) => a.position - b.position
        );
        if (sortedPhotos.length > 0) {
          const thumbPath =
            sortedPhotos[0].thumb_path || sortedPhotos[0].storage_path;
          thumbPaths.push(thumbPath);
          docThumbMap.set(row.id, thumbPath);
        }
      }

      const signedUrlMap = await getCachedSignedUrls(thumbPaths);

      const items: CachedDocumentItem[] = rows.map((row) => {
        const thumbPath = docThumbMap.get(row.id) ?? null;
        const allPaths: string[] = [];
        for (const p of row.document_photos ?? []) {
          allPaths.push(p.storage_path);
          if (p.thumb_path) allPaths.push(p.thumb_path);
        }
        return {
          id: row.id,
          name: row.name,
          createdAt: row.created_at,
          photoCount: row.document_photos?.length ?? 0,
          storagePaths: allPaths,
          thumbPath,
          thumbnailUrl: thumbPath ? signedUrlMap.get(thumbPath) ?? null : null,
        };
      });

      setDocuments(items);
      writeCache('documents', items);
    } catch (err) {
      if (!readCache<CachedDocumentItem[]>('documents')) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load documents.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const target = deleteTarget;
    const previousDocs = documents;

    // Optimistic removal
    const nextDocs = documents.filter((d) => d.id !== target.id);
    setDocuments(nextDocs);
    writeCache('documents', nextDocs);
    setDeleteTarget(null);

    try {
      const supabase = getSupabaseClient();
      if (target.storagePaths.length > 0) {
        const { error: storageError } = await supabase.storage
          .from('documents')
          .remove(target.storagePaths);
        if (storageError) {
          throw new Error(storageError.message);
        }
      }

      const { error: dbError } = await supabase
        .from('documents')
        .delete()
        .eq('id', target.id);

      if (dbError) {
        throw new Error(dbError.message);
      }

      showToast('Document deleted', { variant: 'success' });
    } catch (err) {
      // Revert optimistic update on error
      setDocuments(previousDocs);
      writeCache('documents', previousDocs);
      showToast(err instanceof Error ? err.message : 'Delete failed', {
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  return (
    <AppShell
      title="Documents"
      addLabel="Add document"
      onAdd={() => setAddOpen(true)}
    >
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 animate-pulse rounded-2xl border border-card-border bg-card md:h-56"
            />
          ))}
        </div>
      ) : errorMsg ? (
        <div className="rounded-2xl border border-card-border bg-card p-8 text-center text-on-card shadow-lg">
          <p className="text-sm text-danger">{errorMsg}</p>
          <button
            type="button"
            onClick={() => void loadDocuments()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-card-border bg-card px-6 py-16 text-center text-on-card shadow-lg">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-card-border bg-raised text-accent">
            <FileText className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-on-card">No documents yet</h2>
          <p className="mt-1.5 max-w-xs text-sm text-muted">
            Store up to 5 photos per document privately in your vault.
          </p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-6 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
          >
            Add your first document
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 lg:grid-cols-3">
          {documents.map((doc) => (
            <SwipeToDeleteCard
              key={doc.id}
              deleteLabel={`Delete ${doc.name}`}
              onRequestDelete={() => setDeleteTarget(doc)}
            >
              <div className="group relative rounded-2xl border border-card-border bg-card shadow-lg transition hover:bg-card-hover">
                <Link
                  href={`/documents/view?id=${doc.id}`}
                  className="flex items-center gap-4 p-4 md:block md:p-0"
                >
                  {/* Thumbnail (uses thumb_path only) */}
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-card-border bg-raised md:h-44 md:w-full md:rounded-b-none md:rounded-t-2xl md:border-x-0 md:border-t-0">
                    {doc.thumbnailUrl ? (
                      <img
                        src={doc.thumbnailUrl}
                        alt={doc.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted">
                        <ImageIcon className="h-7 w-7" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="min-w-0 flex-1 md:p-4">
                    <h2 className="truncate text-base font-semibold text-on-card">
                      {doc.name}
                    </h2>
                    <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                      <span>
                        {doc.photoCount} {doc.photoCount === 1 ? 'photo' : 'photos'}
                      </span>
                      <span aria-hidden="true">•</span>
                      <span>{formatDate(doc.createdAt)}</span>
                    </div>
                  </div>
                </Link>

                {/* Desktop hover trash button */}
                <button
                  type="button"
                  onClick={() => setDeleteTarget(doc)}
                  aria-label={`Delete ${doc.name}`}
                  className="absolute right-3 top-3 hidden h-9 w-9 items-center justify-center rounded-xl border border-card-border bg-card/90 text-muted opacity-0 transition hover:border-danger/50 hover:text-danger group-hover:opacity-100 focus-visible:opacity-100 md:flex"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </SwipeToDeleteCard>
          ))}
        </div>
      )}

      {user && addOpen && (
        <AddDocumentModal
          open={addOpen}
          userId={user.id}
          onClose={() => setAddOpen(false)}
          onCreated={() => void loadDocuments()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete document?"
          message={`"${deleteTarget?.name ?? ''}" and all its photos will be permanently deleted.`}
          loading={deleting}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </AppShell>
  );
}
