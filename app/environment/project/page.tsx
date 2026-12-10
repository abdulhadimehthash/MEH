'use client';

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
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import {
  readCache,
  writeCache,
  type CachedEnvProject,
  type CachedEnvVar,
} from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const MASKED_VALUE = '••••••••••••'; // Fixed 12 dots
const MAX_PROJECT_NAME = 60;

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
  const [projectNameDraft, setProjectNameDraft] = useState('');
  const [projectNameError, setProjectNameError] = useState<string | null>(null);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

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
    if (projectNameDraft !== projectName) return true;
    if (draftRows.length !== savedVars.length) return true;
    return draftRows.some((row, idx) => {
      const orig = savedVars[idx];
      if (!orig) return true;
      return row.key !== orig.key || row.value !== orig.value;
    });
  }, [isEditing, projectNameDraft, projectName, draftRows, savedVars]);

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

  const enterEditMode = (addBlankIfEmpty = false) => {
    setRevealedIds(new Set());
    setProjectNameDraft(projectName);
    setProjectNameError(null);
    setRowErrors({});
    if (savedVars.length === 0 && addBlankIfEmpty) {
      setDraftRows([{ localId: crypto.randomUUID(), key: '', value: '' }]);
    } else {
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
    setProjectNameError(null);
  };

  const handleAddRow = () => {
    setDraftRows((prev) => [
      ...prev,
      { localId: crypto.randomUUID(), key: '', value: '' },
    ]);
  };

  const handleRemoveRow = (localId: string) => {
    setDraftRows((prev) => prev.filter((r) => r.localId !== localId));
    setRowErrors((prev) => {
      if (!prev[localId]) return prev;
      const next = { ...prev };
      delete next[localId];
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

    const trimmedProjectName = projectNameDraft.trim();
    if (!trimmedProjectName) {
      setProjectNameError('Project name is required');
      return;
    }
    if (trimmedProjectName.length > MAX_PROJECT_NAME) {
      setProjectNameError(
        `Project name must be ${MAX_PROJECT_NAME} characters or fewer`
      );
      return;
    }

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

      if (trimmedProjectName !== projectName) {
        const { error: renameError } = await supabase
          .from('env_projects')
          .update({ name: trimmedProjectName })
          .eq('id', projectId);

        if (renameError) throw new Error(renameError.message);
      }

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

      setProjectName(trimmedProjectName);
      setSavedVars(normalizedRows);
      writeProjectVarsCache(projectId, normalizedRows);

      const projects = readCache<CachedEnvProject[]>('envProjects');
      if (projects) {
        writeCache(
          'envProjects',
          projects.map((p) =>
            p.id === projectId
              ? { ...p, name: trimmedProjectName, varCount: normalizedRows.length }
              : p
          )
        );
      }

      setIsEditing(false);
      setDraftRows([]);
      setRowErrors({});
      setProjectNameError(null);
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

  const handleCopy = async (value: string) => {
    const ok = await copyWithFallback(value);
    if (ok) {
      showToast('Copied', { variant: 'success' });
    } else {
      showToast('Could not copy to clipboard', { variant: 'error' });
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
            <button
              type="button"
              disabled={loading || Boolean(errorMsg)}
              onClick={() => enterEditMode(savedVars.length === 0)}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-lime transition hover:bg-accent-hover disabled:opacity-40"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>Edit</span>
            </button>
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
              <>
                {/* Desktop table-style list */}
                <div className="hidden md:block">
                  <div className="mb-2.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] gap-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted">
                    <span>KEY</span>
                    <span>VALUE</span>
                    <span className="sr-only">Actions</span>
                  </div>
                  <div className="space-y-2.5">
                    {savedVars.map((item) => {
                      const revealed = revealedIds.has(item.id);
                      return (
                        <div
                          key={item.id}
                          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] items-start gap-3"
                        >
                          <div className="min-w-0 break-all rounded-xl border border-card-border bg-raised px-3.5 py-2.5 font-mono text-sm text-on-card">
                            {item.key}
                          </div>

                          <div className="min-h-[42px] min-w-0 whitespace-pre-wrap break-all rounded-xl border border-card-border bg-raised px-3.5 py-2.5 font-mono text-sm text-on-card">
                            {revealed ? item.value : MASKED_VALUE}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopy(item.value)}
                              aria-label={`Copy value for ${item.key}`}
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
                      );
                    })}
                  </div>
                </div>

                {/* Mobile card list */}
                <div className="space-y-3 md:hidden">
                  {savedVars.map((item) => {
                    const revealed = revealedIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className="space-y-2 rounded-xl border border-card-border bg-card-hover p-3.5"
                      >
                        <div className="break-all rounded-xl border border-card-border bg-raised px-3 py-2 font-mono text-sm font-medium text-on-card">
                          {item.key}
                        </div>

                        <div className="flex items-start gap-2">
                          <div className="min-h-[44px] min-w-0 flex-1 whitespace-pre-wrap break-all rounded-xl border border-card-border bg-raised px-3 py-2.5 font-mono text-sm text-on-card">
                            {revealed ? item.value : MASKED_VALUE}
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleCopy(item.value)}
                            aria-label={`Copy value for ${item.key}`}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-accent transition hover:border-accent/50"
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
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-accent transition hover:border-accent/50"
                          >
                            {revealed ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )
          ) : (
            /* EDIT MODE */
            <div className="space-y-5">
              {/* Project rename input */}
              <div>
                <label
                  htmlFor="edit-project-name"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted"
                >
                  Project name
                </label>
                <input
                  id="edit-project-name"
                  type="text"
                  maxLength={MAX_PROJECT_NAME}
                  disabled={saving}
                  value={projectNameDraft}
                  onChange={(e) => {
                    setProjectNameDraft(e.target.value);
                    setProjectNameError(null);
                  }}
                  aria-label="Project name"
                  className={`w-full rounded-xl border bg-raised px-3.5 py-2.5 text-base font-medium text-on-card placeholder:text-muted focus:outline-none disabled:opacity-50 ${
                    projectNameError
                      ? 'border-danger focus:border-danger'
                      : 'border-card-border focus:border-accent'
                  }`}
                />
                {projectNameError && (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {projectNameError}
                  </p>
                )}
              </div>

              {draftRows.length > 0 && (
                <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] gap-3 px-1 text-xs font-semibold uppercase tracking-wider text-muted md:grid">
                  <span>KEY</span>
                  <span>VALUE</span>
                  <span className="w-10" aria-hidden="true" />
                </div>
              )}

              <div className="space-y-3">
                {draftRows.map((row, idx) => {
                  const rowError = rowErrors[row.localId];
                  return (
                    <div
                      key={row.localId}
                      className="rounded-xl border border-card-border bg-card-hover p-3 md:border-0 md:bg-transparent md:p-0"
                    >
                      <div className="grid grid-cols-1 items-start gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] md:gap-3">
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

                        <div className="flex items-start gap-2 md:contents">
                          <div className="min-w-0 flex-1">
                            <AutoGrowTextarea
                              value={row.value}
                              disabled={saving}
                              onChange={(val) =>
                                handleUpdateValue(row.localId, val)
                              }
                              ariaLabel={`Value ${idx + 1}`}
                              placeholder="value"
                            />
                          </div>

                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleRemoveRow(row.localId)}
                            aria-label={`Delete variable ${row.key || idx + 1}`}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-muted transition hover:border-danger/50 hover:text-danger disabled:opacity-40 md:h-[46px] md:w-[46px]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleAddRow}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-card-border bg-raised px-4 py-3 text-sm font-semibold text-on-card transition hover:border-accent/50 disabled:opacity-40 md:w-auto"
              >
                <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Add variable</span>
              </button>

              {/* Sticky Save / Cancel bar on mobile */}
              <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] z-20 flex items-center gap-2 rounded-2xl border border-card-border bg-card/95 p-3 shadow-2xl backdrop-blur md:hidden">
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
