'use client';

import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Braces,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import type { ParsedEnvEntry } from '@/components/AddFromCopyModal';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import {
  readCache,
  writeCache,
  type CachedEnvProject,
  type CachedEnvVar,
} from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const AddFromCopyModal = dynamic(
  () => import('@/components/AddFromCopyModal').then((m) => m.AddFromCopyModal),
  { ssr: false }
);

const MASKED_VALUE = '••••••••••••'; // Fixed 12 dots

interface DraftRow {
  localId: string;
  id?: string;
  key: string;
  value: string;
}

function AutoGrowTextarea({
  value,
  onChange,
  disabled,
  ariaLabel,
  placeholder,
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  ariaLabel: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      placeholder={placeholder}
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      autoComplete="off"
      inputMode="text"
      className="w-full resize-none overflow-hidden rounded-xl border border-card-border bg-raised px-3.5 py-2.5 font-mono text-base text-on-card placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
    />
  );
}

async function copyWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function readProjectVarsCache(projectId: string): CachedEnvVar[] | null {
  const map = readCache<Record<string, CachedEnvVar[]>>('envVarsByProject');
  return map?.[projectId] ?? null;
}

function writeProjectVarsCache(
  projectId: string,
  vars: CachedEnvVar[]
): void {
  const map =
    readCache<Record<string, CachedEnvVar[]>>('envVarsByProject') ?? {};
  map[projectId] = vars;
  writeCache('envVarsByProject', map);

  const projects = readCache<CachedEnvProject[]>('envProjects');
  if (projects) {
    writeCache(
      'envProjects',
      projects.map((p) =>
        p.id === projectId ? { ...p, varCount: vars.length } : p
      )
    );
  }
}

function EnvironmentProjectContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const projectId = searchParams.get('id') ?? '';

  const cachedProject = useMemo(() => {
    if (!projectId) return null;
    return (
      readCache<CachedEnvProject[]>('envProjects')?.find(
        (p) => p.id === projectId
      ) ?? null
    );
  }, [projectId]);

  const initialVars = projectId ? readProjectVarsCache(projectId) : null;

  const [projectName, setProjectName] = useState(cachedProject?.name ?? '');
  const [savedVars, setSavedVars] = useState<CachedEnvVar[]>(
    initialVars ?? []
  );
  const [loading, setLoading] = useState(!initialVars || !cachedProject);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());

  const [isEditing, setIsEditing] = useState(false);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const loadProjectData = useCallback(async () => {
    if (!session) return;
    if (!projectId) {
      setErrorMsg('Missing project ID.');
      setLoading(false);
      return;
    }

    if (!readProjectVarsCache(projectId)) {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const [projectRes, varsRes] = await Promise.all([
        supabase
          .from('env_projects')
          .select('id, name')
          .eq('id', projectId)
          .single(),
        supabase
          .from('env_vars')
          .select('id, project_id, key, value, position')
          .eq('project_id', projectId)
          .order('position', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (projectRes.error || !projectRes.data) {
        throw new Error(projectRes.error?.message || 'Project not found');
      }
      if (varsRes.error) {
        throw new Error(varsRes.error.message);
      }

      const nextName = projectRes.data.name as string;
      const rows = (varsRes.data ?? []) as CachedEnvVar[];

      setProjectName(nextName);
      setSavedVars(rows);
      writeProjectVarsCache(projectId, rows);
    } catch (err) {
      if (!readProjectVarsCache(projectId)) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Failed to load environment variables.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [session, projectId]);

  useEffect(() => {
    void loadProjectData();
  }, [loadProjectData]);

  // Re-mask all values when leaving/hiding the page or locking
  useEffect(() => {
    if (!session) {
      setRevealedIds(new Set());
    }
  }, [session]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setRevealedIds(new Set());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      setRevealedIds(new Set());
    };
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!isEditing) return false;
    if (draftRows.length !== savedVars.length) return true;
    return draftRows.some((row, idx) => {
      const orig = savedVars[idx];
      if (!orig) return true;
      return row.key !== orig.key || row.value !== orig.value;
    });
  }, [isEditing, draftRows, savedVars]);

  // Warn on browser reload/close or internal link navigation when dirty
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      const confirmed = window.confirm(
        'You have unsaved changes. Leave without saving?'
      );
      if (!confirmed) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, [hasUnsavedChanges]);

  // Close Export dropdown on outside click or Escape
  useEffect(() => {
    if (!exportOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportOpen]);

  const enterEditMode = (addBlankIfEmpty = false) => {
    setExportOpen(false);
    setRowErrors({});
    if (savedVars.length === 0 && addBlankIfEmpty) {
      const newId = crypto.randomUUID();
      setDraftRows([{ localId: newId, key: '', value: '' }]);
      setRevealedIds(new Set([newId]));
    } else {
      setRevealedIds(new Set());
      setDraftRows(
        savedVars.map((v) => ({
          localId: v.id,
          id: v.id,
          key: v.key,
          value: v.value,
        }))
      );
    }
    setIsEditing(true);
  };

  const handleCancel = () => {
    setIsEditing(false);
    setDraftRows([]);
    setRowErrors({});
    setRevealedIds(new Set());
  };

  const handleAddRow = () => {
    const newId = crypto.randomUUID();
    setDraftRows((prev) => [
      ...prev,
      { localId: newId, key: '', value: '' },
    ]);
    // New rows start revealed so user can type straight away
    setRevealedIds((prev) => {
      const next = new Set(prev);
      next.add(newId);
      return next;
    });
  };

  const handleRemoveRow = (localId: string) => {
    setDraftRows((prev) => prev.filter((r) => r.localId !== localId));
    setRowErrors((prev) => {
      if (!prev[localId]) return prev;
      const next = { ...prev };
      delete next[localId];
      return next;
    });
    setRevealedIds((prev) => {
      if (!prev.has(localId)) return prev;
      const next = new Set(prev);
      next.delete(localId);
      return next;
    });
  };

  const handleUpdateKey = (localId: string, nextKey: string) => {
    setDraftRows((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, key: nextKey } : r))
    );
    setRowErrors((prev) => {
      if (!prev[localId]) return prev;
      const next = { ...prev };
      delete next[localId];
      return next;
    });
  };

  const handleUpdateValue = (localId: string, nextValue: string) => {
    setDraftRows((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, value: nextValue } : r))
    );
  };

  const handleSave = async () => {
    if (!user || !projectId) return;

    // Validate: trim ONLY key, never alter value
    const errors: Record<string, string> = {};
    const seenKeys = new Map<string, string>();

    for (const row of draftRows) {
      const trimmedKey = row.key.trim();
      if (!trimmedKey) {
        errors[row.localId] = 'Key is required';
        continue;
      }
      if (seenKeys.has(trimmedKey)) {
        errors[row.localId] = `Duplicate key "${trimmedKey}"`;
      } else {
        seenKeys.set(trimmedKey, row.localId);
      }
    }

    if (Object.keys(errors).length > 0) {
      setRowErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const supabase = getSupabaseClient();

      const keptIds = new Set(
        draftRows.map((r) => r.id).filter((id): id is string => Boolean(id))
      );
      const deletedIds = savedVars
        .map((v) => v.id)
        .filter((id) => !keptIds.has(id));

      if (deletedIds.length > 0) {
        const { error: delError } = await supabase
          .from('env_vars')
          .delete()
          .in('id', deletedIds);
        if (delError) throw new Error(delError.message);
      }

      const now = new Date().toISOString();
      const normalizedRows: CachedEnvVar[] = draftRows.map((row, idx) => ({
        id: row.id ?? crypto.randomUUID(),
        project_id: projectId,
        key: row.key.trim(),
        value: row.value, // exact plain text, never trimmed or altered
        position: idx,
      }));

      if (normalizedRows.length > 0) {
        const payload = normalizedRows.map((r) => ({
          id: r.id,
          user_id: user.id,
          project_id: projectId,
          key: r.key,
          value: r.value,
          position: r.position,
          updated_at: now,
        }));

        const { error: upsertError } = await supabase
          .from('env_vars')
          .upsert(payload, { onConflict: 'id' });

        if (upsertError) throw new Error(upsertError.message);
      }

      setSavedVars(normalizedRows);
      writeProjectVarsCache(projectId, normalizedRows);

      setIsEditing(false);
      setDraftRows([]);
      setRowErrors({});
      setRevealedIds(new Set());
      showToast('Saved', { variant: 'success' });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save variables',
        { variant: 'error' }
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const revealRow = (id: string) => {
    setRevealedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleCopyLine = async (key: string, value: string) => {
    const ok = await copyWithFallback(`${key}=${value}`);
    if (ok) {
      showToast('Copied', { variant: 'success' });
    } else {
      showToast('Could not copy to clipboard', { variant: 'error' });
    }
  };

  const handleCopyEnvVars = async () => {
    setExportOpen(false);
    if (savedVars.length === 0) return;
    const payload = savedVars.map((v) => `${v.key}=${v.value}`).join('\n');
    const ok = await copyWithFallback(payload);
    if (ok) {
      showToast(`Copied ${savedVars.length} variables`, {
        variant: 'success',
      });
    } else {
      showToast('Could not copy to clipboard', { variant: 'error' });
    }
  };

  const existingDraftKeys = useMemo(
    () =>
      new Set(
        draftRows.map((r) => r.key.trim()).filter((k) => k.length > 0)
      ),
    [draftRows]
  );

  const handleImportFromCopy = (
    entries: ParsedEnvEntry[],
    duplicateStrategy: 'update' | 'skip'
  ) => {
    const entryMap = new Map(entries.map((e) => [e.key, e.value]));
    const updatedLocalIds: string[] = [];
    let updatedCount = 0;
    let addedCount = 0;

    const nextRows = draftRows.map((row) => {
      const k = row.key.trim();
      if (k && entryMap.has(k)) {
        if (duplicateStrategy === 'update') {
          updatedCount++;
          updatedLocalIds.push(row.localId);
          return { ...row, value: entryMap.get(k)! };
        }
      }
      return row;
    });

    const existingSet = new Set(
      draftRows.map((r) => r.key.trim()).filter(Boolean)
    );

    for (const entry of entries) {
      if (!existingSet.has(entry.key)) {
        addedCount++;
        nextRows.push({
          localId: crypto.randomUUID(),
          key: entry.key,
          value: entry.value,
        });
        existingSet.add(entry.key);
      }
    }

    setDraftRows(nextRows);

    if (updatedLocalIds.length > 0) {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        updatedLocalIds.forEach((id) => next.delete(id));
        return next;
      });
      setRowErrors((prev) => {
        const next = { ...prev };
        updatedLocalIds.forEach((id) => delete next[id]);
        return next;
      });
    }

    if (addedCount > 0 && updatedCount > 0) {
      showToast(
        `Added ${addedCount} ${addedCount === 1 ? 'variable' : 'variables'}, Updated ${updatedCount}`,
        { variant: 'success' }
      );
    } else if (updatedCount > 0) {
      showToast(
        `Updated ${updatedCount} ${updatedCount === 1 ? 'variable' : 'variables'}`,
        { variant: 'success' }
      );
    } else if (addedCount > 0) {
      showToast(
        `Added ${addedCount} ${addedCount === 1 ? 'variable' : 'variables'}`,
        { variant: 'success' }
      );
    }
  };

  return (
    <AppShell title={projectName || 'Project'} backHref="/environment">
      <section className="rounded-2xl border border-card-border bg-card p-5 text-on-card shadow-lg md:p-6">
        {/* Card header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-card-border pb-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-on-card">
              Environment Variables
            </h2>
            <p className="mt-1 text-sm text-muted">
              Set environment-specific config and secrets, then read those values from your code.
            </p>
          </div>

          {!isEditing ? (
            <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
              {!loading && !errorMsg && savedVars.length > 0 && (
                <div ref={exportMenuRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={exportOpen}
                    onClick={() => setExportOpen((prev) => !prev)}
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-card-border bg-raised px-4 py-2 text-sm font-semibold text-accent transition hover:border-accent/50"
                  >
                    <span>Export</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        exportOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {exportOpen && (
                    <div
                      role="menu"
                      aria-label="Export options"
                      className="absolute right-0 z-30 mt-2 w-48 rounded-xl border border-card-border bg-card p-1.5 shadow-2xl"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleCopyEnvVars()}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-on-card transition hover:bg-raised"
                      >
                        <Copy
                          className="h-4 w-4 shrink-0 text-accent"
                          aria-hidden="true"
                        />
                        <span>Copy env vars</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={loading || Boolean(errorMsg)}
                onClick={() => enterEditMode(savedVars.length === 0)}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-lime transition hover:bg-accent-hover disabled:opacity-40"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>Edit</span>
              </button>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleCancel}
                className="rounded-xl border border-card-border bg-raised px-4 py-2 text-sm font-medium text-on-card transition hover:border-accent/50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-lime transition hover:bg-accent-hover disabled:opacity-40"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="pt-5">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-14 animate-pulse rounded-xl border border-card-border bg-raised"
                />
              ))}
            </div>
          ) : errorMsg ? (
            <div className="py-10 text-center">
              <p className="text-sm text-danger">{errorMsg}</p>
              <div className="mt-4 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void loadProjectData()}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={() => router.replace('/environment')}
                  className="rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/50"
                >
                  Back
                </button>
              </div>
            </div>
          ) : !isEditing ? (
            savedVars.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-card-border bg-raised text-accent">
                  <Braces className="h-7 w-7" aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold text-on-card">
                  No variables yet
                </h3>
                <button
                  type="button"
                  onClick={() => enterEditMode(true)}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add variable</span>
                </button>
              </div>
            ) : (
              /* VIEW MODE: unified responsive row layout */
              <div>
                <div className="mb-2.5 hidden grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_88px] gap-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted sm:grid">
                  <span>KEY</span>
                  <span>VALUE</span>
                  <span className="sr-only">Actions</span>
                </div>

                <div className="space-y-3 sm:space-y-2.5">
                  {savedVars.map((item) => {
                    const revealed = revealedIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-card-border bg-card-hover p-3 sm:border-0 sm:bg-transparent sm:p-0"
                      >
                        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] sm:gap-3">
                          <div className="min-w-0 break-all rounded-xl border border-card-border bg-raised px-3.5 py-2.5 font-mono text-sm text-on-card">
                            {item.key}
                          </div>

                          <div className="flex items-start gap-2 sm:contents">
                            <div
                              className={`min-h-[42px] min-w-0 flex-1 rounded-xl border border-card-border bg-raised px-3 py-2.5 font-mono text-sm text-on-card sm:px-3.5 ${
                                revealed
                                  ? 'whitespace-pre-wrap break-all'
                                  : 'whitespace-nowrap tracking-tight sm:tracking-normal'
                              }`}
                            >
                              {revealed ? item.value : MASKED_VALUE}
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleCopyLine(item.key, item.value)}
                                aria-label={`Copy ${item.key}=value`}
                                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-accent transition hover:border-accent/50"
                              >
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleReveal(item.id)}
                                aria-label={
                                  revealed
                                    ? `Hide value for ${item.key}`
                                    : `Show value for ${item.key}`
                                }
                                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-accent transition hover:border-accent/50"
                              >
                                {revealed ? (
                                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Eye className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          ) : (
            /* EDIT MODE: KEY | VALUE | [copy] [eye] [trash] */
            <div className="space-y-4">
              {draftRows.length > 0 && (
                <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_136px] gap-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted sm:grid">
                  <span>KEY</span>
                  <span>VALUE</span>
                  <span className="sr-only">Actions</span>
                </div>
              )}

              <div className="space-y-3">
                {draftRows.map((row, idx) => {
                  const rowError = rowErrors[row.localId];
                  const revealed = revealedIds.has(row.localId);
                  return (
                    <div
                      key={row.localId}
                      className="rounded-xl border border-card-border bg-card-hover p-3 sm:border-0 sm:bg-transparent sm:p-0"
                    >
                      <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] sm:gap-3">
                        <div className="min-w-0">
                          <input
                            type="text"
                            value={row.key}
                            disabled={saving}
                            onChange={(e) =>
                              handleUpdateKey(row.localId, e.target.value)
                            }
                            placeholder={`KEY_${idx + 1}`}
                            aria-label={`Key ${idx + 1}`}
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            autoComplete="off"
                            inputMode="text"
                            className={`w-full rounded-xl border bg-raised px-3.5 py-2.5 font-mono text-base text-on-card placeholder:text-muted focus:outline-none disabled:opacity-50 ${
                              rowError
                                ? 'border-danger focus:border-danger'
                                : 'border-card-border focus:border-accent'
                            }`}
                          />
                          {rowError && (
                            <p role="alert" className="mt-1 text-xs text-danger">
                              {rowError}
                            </p>
                          )}
                        </div>

                        <div className="flex items-start gap-2 sm:contents">
                          <div className="min-w-0 flex-1">
                            {revealed ? (
                              <AutoGrowTextarea
                                value={row.value}
                                disabled={saving}
                                onChange={(val) =>
                                  handleUpdateValue(row.localId, val)
                                }
                                ariaLabel={`Value ${idx + 1}`}
                                placeholder="value"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => revealRow(row.localId)}
                                aria-label={`Reveal value for ${row.key || idx + 1} to edit`}
                                className="min-h-[46px] w-full whitespace-nowrap rounded-xl border border-card-border bg-raised px-3 py-2.5 text-left font-mono text-sm tracking-tight text-on-card transition hover:border-accent/50 disabled:opacity-50 sm:px-3.5 sm:text-base sm:tracking-normal"
                              >
                                {MASKED_VALUE}
                              </button>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleCopyLine(row.key, row.value)}
                              aria-label={`Copy ${row.key || idx + 1}=value`}
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-accent transition hover:border-accent/50 disabled:opacity-40 sm:h-[46px] sm:w-10"
                            >
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => toggleReveal(row.localId)}
                              aria-label={
                                revealed
                                  ? `Hide value for ${row.key || idx + 1}`
                                  : `Show value for ${row.key || idx + 1}`
                              }
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-accent transition hover:border-accent/50 disabled:opacity-40 sm:h-[46px] sm:w-10"
                            >
                              {revealed ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleRemoveRow(row.localId)}
                              aria-label={`Delete variable ${row.key || idx + 1}`}
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-muted transition hover:border-danger/50 hover:text-danger disabled:opacity-40 sm:h-[46px] sm:w-10"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleAddRow}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-card-border bg-raised px-4 py-3 text-sm font-semibold text-on-card transition hover:border-accent/50 disabled:opacity-40 sm:w-auto"
                >
                  <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>Add variable</span>
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setImportOpen(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-card-border bg-raised px-4 py-3 text-sm font-semibold text-on-card transition hover:border-accent/50 disabled:opacity-40 sm:w-auto"
                >
                  <ClipboardPaste
                    className="h-4 w-4 text-accent"
                    aria-hidden="true"
                  />
                  <span>Add from Copy</span>
                </button>
              </div>

              {/* Sticky Save / Cancel bar on mobile */}
              <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] z-20 flex items-center gap-2 rounded-2xl border border-card-border bg-card/95 p-3 shadow-2xl backdrop-blur sm:hidden">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleCancel}
                  className="flex-1 rounded-xl border border-card-border bg-raised px-4 py-3 text-sm font-medium text-on-card transition hover:border-accent/50 disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="flex-1 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-on-lime transition hover:bg-accent-hover disabled:opacity-40"
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {importOpen && (
        <AddFromCopyModal
          open={importOpen}
          existingKeys={existingDraftKeys}
          onClose={() => setImportOpen(false)}
          onImport={handleImportFromCopy}
        />
      )}
    </AppShell>
  );
}

export default function EnvironmentProjectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-4">
          <div className="h-16 w-48 animate-pulse rounded-2xl border border-card-border bg-card" />
        </div>
      }
    >
      <EnvironmentProjectContent />
    </Suspense>
  );
}
