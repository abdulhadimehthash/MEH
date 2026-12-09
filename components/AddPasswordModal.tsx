'use client';

import { useEffect, useState } from 'react';
import { Briefcase, Eye, EyeOff, Rocket, User, Users } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { getSupabaseClient } from '@/lib/supabase';
import { useToast } from '@/components/ToastProvider';

export type PasswordCategory = 'personal' | 'work' | 'friends' | 'ventures';

export const PASSWORD_CATEGORIES: Array<{
  id: PasswordCategory;
  label: string;
}> = [
  { id: 'personal', label: 'Personal' },
  { id: 'work', label: 'Work' },
  { id: 'friends', label: 'Friends' },
  { id: 'ventures', label: 'Ventures' },
];

const CATEGORY_ICONS = {
  personal: User,
  work: Briefcase,
  friends: Users,
  ventures: Rocket,
} as const;

interface AddPasswordModalProps {
  open: boolean;
  userId: string;
  initialCategory: PasswordCategory;
  onClose: () => void;
  onCreated: (category: PasswordCategory) => void;
}

export function AddPasswordModal({
  open,
  userId,
  initialCategory,
  onClose,
  onCreated,
}: AddPasswordModalProps) {
  const { showToast } = useToast();
  const [category, setCategory] = useState<PasswordCategory>(initialCategory);
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCategory(initialCategory);
      setTitle('');
      setUsername('');
      setPassword('');
      setShowPassword(false);
      setErrorMsg(null);
      setSaving(false);
    }
  }, [open, initialCategory]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedUsername = username.trim();

    if (!trimmedTitle || !trimmedUsername || !password) {
      setErrorMsg('Please fill in all required fields.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('passwords').insert({
        user_id: userId,
        category,
        title: trimmedTitle,
        username: trimmedUsername,
        password,
      });

      if (error) {
        throw new Error(error.message);
      }

      showToast('Password saved', { variant: 'success' });
      onCreated(category);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New Password" disableClose={saving}>
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* 1. Choose category first */}
        <div>
          <span className="mb-2 block text-sm font-medium text-on-card">
            1. Category
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            {PASSWORD_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id];
              const selected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={saving}
                  onClick={() => setCategory(cat.id)}
                  className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left text-sm font-semibold transition ${
                    selected
                      ? 'border-accent bg-accent text-on-silver'
                      : 'border-card-border bg-card-hover text-on-card hover:border-accent/40'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Title */}
        <div>
          <label htmlFor="pw-title" className="mb-2 block text-sm font-medium text-on-card">
            Title <span className="text-danger">*</span>
          </label>
          <input
            id="pw-title"
            type="text"
            required
            disabled={saving}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Gate code, Bank PIN, Wi-Fi"
            className="w-full rounded-xl border border-card-border bg-card-hover px-4 py-3 text-sm text-on-card placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* 3. Email or username */}
        <div>
          <label htmlFor="pw-username" className="mb-2 block text-sm font-medium text-on-card">
            Email or username <span className="text-danger">*</span>
          </label>
          <input
            id="pw-username"
            type="text"
            required
            disabled={saving}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="user@example.com or account ID"
            className="w-full rounded-xl border border-card-border bg-card-hover px-4 py-3 text-sm text-on-card placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* 4. Password */}
        <div>
          <label htmlFor="pw-secret" className="mb-2 block text-sm font-medium text-on-card">
            Password <span className="text-danger">*</span>
          </label>
          <div className="relative">
            <input
              id="pw-secret"
              type={showPassword ? 'text' : 'password'}
              required
              disabled={saving}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password or code"
              className="w-full rounded-xl border border-card-border bg-card-hover py-3 pl-4 pr-12 text-sm text-on-card placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:text-on-card"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
            {errorMsg}
          </p>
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
            disabled={saving}
            className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-silver transition hover:opacity-90 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
