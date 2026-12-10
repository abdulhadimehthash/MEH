'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { getSupabaseClient } from '@/lib/supabase';
import { useToast } from '@/components/ToastProvider';
import type { CachedEnvProject } from '@/lib/cache';

const MAX_PROJECT_NAME = 60;

interface AddEnvProjectModalProps {
  open: boolean;
  userId: string;
  nextPosition: number;
  onClose: () => void;
  onCreated: (project: CachedEnvProject) => void;
}

export function AddEnvProjectModal({
  open,
  userId,
  nextPosition,
  onClose,
  onCreated,
}: AddEnvProjectModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setSaving(false);
      setErrorMsg(null);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Project name is required.');
      return;
    }
    if (trimmed.length > MAX_PROJECT_NAME) {
      setErrorMsg(`Project name must be ${MAX_PROJECT_NAME} characters or fewer.`);
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('env_projects')
        .insert({
          user_id: userId,
          name: trimmed,
          position: nextPosition,
        })
        .select('id, name, position, created_at')
        .single();

      if (error || !data) {
        throw new Error(error?.message || 'Could not create project');
      }

      const created: CachedEnvProject = {
        id: data.id as string,
        name: data.name as string,
        position: data.position as number,
        created_at: data.created_at as string,
        varCount: 0,
      };

      showToast('Project created', { variant: 'success' });
      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New Project" disableClose={saving}>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="env-project-name"
            className="mb-2 block text-sm font-medium text-on-card"
          >
            Project name <span className="text-danger">*</span>
          </label>
          <input
            id="env-project-name"
            type="text"
            required
            autoFocus
            maxLength={MAX_PROJECT_NAME}
            disabled={saving}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. MEH Production, Portfolio API"
            className="w-full rounded-xl border border-card-border bg-raised px-4 py-3 text-base text-on-card placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
          />
          <p className="mt-1.5 text-right text-xs text-muted">
            {name.trim().length}/{MAX_PROJECT_NAME}
          </p>
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
          >
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/50 disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
