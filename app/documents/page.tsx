'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Image as ImageIcon, RefreshCw, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AddDocumentModal } from '@/components/AddDocumentModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SwipeToDeleteCard } from '@/components/SwipeToDeleteCard';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { getSupabaseClient } from '@/lib/supabase';

interface PhotoRow {
  id: string;
  storage_path: string;
  position: number;
}

interface DocumentRow {
  id: string;
  name: string;
  created_at: string;
  document_photos: PhotoRow[];
}

interface DocumentItem {
  id: string;
  name: string;
  createdAt: string;
  photoCount: number;
  storagePaths: string[];
  thumbnailUrl: string | null;
}

export default function DocumentsPage() {
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('documents')
        .select('id, name, created_at, document_photos(id, storage_path, position)')
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(error.message);
      }

      const rows = (data ?? []) as DocumentRow[];
      const firstPaths: string[] = [];
      const docFirstPathMap = new Map<string, string>();

      for (const row of rows) {
        const sortedPhotos = [...(row.document_photos ?? [])].sort(
          (a, b) => a.position - b.position
        );
        if (sortedPhotos.length > 0) {
          const firstPath = sortedPhotos[0].storage_path;
          firstPaths.push(firstPath);
          docFirstPathMap.set(row.id, firstPath);
        }
      }

      const signedUrlMap = new Map<string, string>();
      if (firstPaths.length > 0) {
        const { data: signedData, error: signedError } = await supabase.storage
          .from('documents')
          .createSignedUrls(firstPaths, 900);

        if (!signedError && signedData) {
          for (const entry of signedData) {
            if (entry.path && entry.signedUrl) {
              signedUrlMap.set(entry.path, entry.signedUrl);
            }
          }
        }
      }

      const items: DocumentItem[] = rows.map((row) => {
        const firstPath = docFirstPathMap.get(row.id);
        return {
          id: row.id,
          name: row.name,
          createdAt: row.created_at,
          photoCount: row.document_photos?.length ?? 0,
          storagePaths: (row.document_photos ?? []).map((p) => p.storage_path),
          thumbnailUrl: firstPath ? signedUrlMap.get(firstPath) ?? null : null,
        };
      });

      setDocuments(items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load documents.');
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

      setDocuments((prev) => prev.filter((d) => d.id !== target.id));
      setDeleteTarget(null);
      showToast('Document deleted', { variant: 'success' });
    } catch (err) {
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
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-silver transition hover:opacity-90"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-card-border bg-card px-6 py-16 text-center text-on-card shadow-lg">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-card-border bg-card-hover text-accent">
            <FileText className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-on-card">No documents yet</h2>
          <p className="mt-1.5 max-w-xs text-sm text-muted">
            Store up to 5 photos per document privately in your vault.
          </p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-6 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-silver transition hover:opacity-90"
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
              <div className="group relative rounded-2xl border border-card-border bg-card transition hover:bg-card-hover shadow-lg">
                <Link
                  href={`/documents/${doc.id}`}
                  className="flex items-center gap-4 p-4 md:block md:p-0"
                >
                  {/* Thumbnail */}
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-card-border bg-card-hover md:h-44 md:w-full md:rounded-b-none md:rounded-t-2xl md:border-x-0 md:border-t-0">
                    {doc.thumbnailUrl ? (
                      <img
                        src={doc.thumbnailUrl}
                        alt={doc.name}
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

      {user && (
        <AddDocumentModal
          open={addOpen}
          userId={user.id}
          onClose={() => setAddOpen(false)}
          onCreated={() => void loadDocuments()}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete document?"
        message={`"${deleteTarget?.name ?? ''}" and all its photos will be permanently deleted.`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
