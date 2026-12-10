'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Braces, ChevronRight, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SwipeToDeleteCard } from '@/components/SwipeToDeleteCard';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import {
  readCache,
  writeCache,
  type CachedEnvProject,
} from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const AddEnvProjectModal = dynamic(
  () =>
    import('@/components/AddEnvProjectModal').then((m) => m.AddEnvProjectModal),
  { ssr: false }
);

const ConfirmDialog = dynamic(
  () => import('@/components/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

interface ProjectRow {
  id: string;
  name: string;
  position: number;
  created_at: string;
  env_vars: Array<{ count: number }>;
}

export default function EnvironmentProjectsPage() {
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const initialCache = readCache<CachedEnvProject[]>('envProjects');
  const [projects, setProjects] = useState<CachedEnvProject[]>(
    initialCache ?? []
  );
  const [loading, setLoading] = useState(!initialCache);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CachedEnvProject | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadProjects = useCallback(async () => {
    if (!session) return;
    if (!readCache<CachedEnvProject[]>('envProjects')) {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('env_projects')
        .select('id, name, position, created_at, env_vars(count)')
        .order('position', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw new Error(error.message);

      const rows = (data ?? []) as ProjectRow[];
      const items: CachedEnvProject[] = rows.map((row) => ({
        id: row.id,
        name: row.name,
        position: row.position,
        created_at: row.created_at,
        varCount: row.env_vars?.[0]?.count ?? 0,
      }));

      setProjects(items);
      writeCache('envProjects', items);
    } catch (err) {
      if (!readCache<CachedEnvProject[]>('envProjects')) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load projects.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const target = deleteTarget;
    const previousProjects = projects;

    // Optimistic delete
    const nextProjects = projects.filter((p) => p.id !== target.id);
    setProjects(nextProjects);
    writeCache('envProjects', nextProjects);
    setDeleteTarget(null);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('env_projects')
        .delete()
        .eq('id', target.id);

      if (error) throw new Error(error.message);
      showToast('Project deleted', { variant: 'success' });
    } catch (err) {
      setProjects(previousProjects);
      writeCache('envProjects', previousProjects);
      showToast(err instanceof Error ? err.message : 'Delete failed', {
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const desktopAddButton = (
    <button
      type="button"
      onClick={() => setAddOpen(true)}
      className="hidden items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-lime transition hover:bg-accent-hover md:inline-flex"
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      <span>Add project</span>
    </button>
  );

  return (
    <AppShell title="Environment" headerRight={desktopAddButton}>
      <div className="space-y-4">
        {/* Mobile full-width Add project button at top */}
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 py-3.5 text-sm font-semibold text-on-lime shadow-lg transition hover:bg-accent-hover active:scale-[0.99] md:hidden"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add project</span>
        </button>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-2xl border border-card-border bg-card"
              />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-card-border bg-card p-8 text-center text-on-card shadow-lg">
            <p className="text-sm text-danger">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadProjects()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-card-border bg-card px-6 py-16 text-center text-on-card shadow-lg">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-card-border bg-raised text-accent">
              <Braces className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-on-card">
              No projects yet
            </h2>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add project</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {projects.map((project) => (
              <SwipeToDeleteCard
                key={project.id}
                deleteLabel={`Delete ${project.name}`}
                onRequestDelete={() => setDeleteTarget(project)}
              >
                <div className="group flex items-center justify-between gap-3 rounded-2xl border border-card-border bg-card p-4 text-on-card shadow-lg transition hover:bg-card-hover">
                  <Link
                    href={`/environment/project/?id=${project.id}`}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-on-card">
                        {project.name}
                      </h2>
                      <p className="mt-1 text-xs text-muted">
                        {project.varCount}{' '}
                        {project.varCount === 1 ? 'variable' : 'variables'}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-muted md:hidden"
                      aria-hidden="true"
                    />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(project)}
                    aria-label={`Delete ${project.name}`}
                    className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-muted opacity-0 transition hover:border-danger/50 hover:text-danger group-hover:opacity-100 focus-visible:opacity-100 md:flex"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </SwipeToDeleteCard>
            ))}
          </div>
        )}
      </div>

      {user && addOpen && (
        <AddEnvProjectModal
          open={addOpen}
          userId={user.id}
          nextPosition={projects.length}
          onClose={() => setAddOpen(false)}
          onCreated={(created) => {
            const next = [...projects, created];
            setProjects(next);
            writeCache('envProjects', next);
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete project?"
          message="Delete this project and all its variables? This cannot be undone."
          loading={deleting}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </AppShell>
  );
}
