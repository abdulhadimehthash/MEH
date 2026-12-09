'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  PASSWORD_CATEGORIES,
  type PasswordCategory,
} from '@/components/AddPasswordModal';
import { SwipeToDeleteCard } from '@/components/SwipeToDeleteCard';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import {
  readCache,
  writeCache,
  type CachedPasswordEntry,
} from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const AddPasswordModal = dynamic(
  () => import('@/components/AddPasswordModal').then((m) => m.AddPasswordModal),
  { ssr: false }
);

const ConfirmDialog = dynamic(
  () => import('@/components/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

export default function PasswordsPage() {
  const { user, session } = useAuth();
  const { showToast } = useToast();

  const initialCache = readCache<CachedPasswordEntry[]>('passwords');
  const [selectedCategory, setSelectedCategory] =
    useState<PasswordCategory>('personal');
  const [entries, setEntries] = useState<CachedPasswordEntry[]>(
    initialCache ?? []
  );
  const [loading, setLoading] = useState(!initialCache);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());

  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CachedPasswordEntry | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadPasswords = useCallback(async () => {
    if (!session) return;
    if (!readCache<CachedPasswordEntry[]>('passwords')) {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('passwords')
        .select('id, category, title, username, password, created_at')
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw new Error(error.message);
      const nextEntries = (data ?? []) as CachedPasswordEntry[];
      setEntries(nextEntries);
      writeCache('passwords', nextEntries);
    } catch (err) {
      if (!readCache<CachedPasswordEntry[]>('passwords')) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load passwords.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadPasswords();
  }, [loadPasswords]);

  const filteredEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (entry.category !== selectedCategory) return false;
      if (!query) return true;
      return (
        entry.title.toLowerCase().includes(query) ||
        entry.username.toLowerCase().includes(query)
      );
    });
  }, [entries, selectedCategory, searchQuery]);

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

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast('Copied', { variant: 'success' });
    } catch {
      showToast('Could not copy to clipboard', { variant: 'error' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const target = deleteTarget;
    const previousEntries = entries;

    // Optimistic removal
    const nextEntries = entries.filter((item) => item.id !== target.id);
    setEntries(nextEntries);
    writeCache('passwords', nextEntries);
    setDeleteTarget(null);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('passwords')
        .delete()
        .eq('id', target.id);

      if (error) throw new Error(error.message);
      showToast('Deleted', { variant: 'success' });
    } catch (err) {
      setEntries(previousEntries);
      writeCache('passwords', previousEntries);
      showToast(err instanceof Error ? err.message : 'Delete failed', {
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="Passwords"
      addLabel="Add password"
      onAdd={() => setAddOpen(true)}
    >
      <div className="space-y-4">
        {/* Category tabs + Search box inside a dark card */}
        <div className="space-y-3 rounded-2xl border border-card-border bg-card p-4 text-on-card shadow-lg">
          <div
            role="tablist"
            aria-label="Password categories"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {PASSWORD_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-accent text-on-lime'
                      : 'border border-card-border bg-raised text-muted hover:text-on-card'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${
                PASSWORD_CATEGORIES.find((c) => c.id === selectedCategory)?.label ?? ''
              }…`}
              aria-label="Search passwords in selected category"
              className="w-full rounded-xl border border-card-border bg-raised py-2.5 pl-10 pr-4 text-sm text-on-card placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {/* Entries list */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-2xl border border-card-border bg-card"
              />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-card-border bg-card p-8 text-center text-on-card shadow-lg">
            <p className="text-sm text-danger">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadPasswords()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-card-border bg-card px-6 py-16 text-center text-on-card shadow-lg">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-card-border bg-raised text-accent">
              <KeyRound className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-on-card">
              {searchQuery ? 'No matching entries' : 'No entries yet'}
            </h2>
            <p className="mt-1.5 max-w-xs text-sm text-muted">
              {searchQuery
                ? 'Try a different search term.'
                : `Add your first ${
                    PASSWORD_CATEGORIES.find((c) => c.id === selectedCategory)?.label.toLowerCase() ?? ''
                  } entry.`}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="mt-6 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
              >
                Add entry
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredEntries.map((entry) => {
              const revealed = revealedIds.has(entry.id);
              return (
                <SwipeToDeleteCard
                  key={entry.id}
                  deleteLabel={`Delete ${entry.title}`}
                  onRequestDelete={() => setDeleteTarget(entry)}
                >
                  <div className="group flex items-center justify-between gap-3 rounded-2xl border border-card-border bg-card p-4 text-on-card shadow-lg transition hover:bg-card-hover">
                    <div className="min-w-0 flex-1 space-y-1">
                      <h2 className="truncate text-base font-semibold text-on-card">
                        {entry.title}
                      </h2>

                      <button
                        type="button"
                        onClick={() => void copyText(entry.username)}
                        title="Tap to copy username"
                        className="block max-w-full truncate text-left text-sm text-muted transition hover:text-on-card"
                      >
                        {entry.username}
                      </button>

                      <p className="font-mono text-sm tracking-wider text-on-card">
                        {revealed ? entry.password : '••••••••'}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleReveal(entry.id)}
                        aria-label={revealed ? `Hide password for ${entry.title}` : `Show password for ${entry.title}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-on-card transition hover:border-accent/50"
                      >
                        {revealed ? (
                          <EyeOff className="h-4 w-4 text-accent" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4 text-accent" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void copyText(entry.password)}
                        aria-label={`Copy password for ${entry.title}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-on-card transition hover:border-accent/50"
                      >
                        <Copy className="h-4 w-4 text-accent" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(entry)}
                        aria-label={`Delete ${entry.title}`}
                        className="hidden h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-muted opacity-0 transition hover:border-danger/50 hover:text-danger group-hover:opacity-100 focus-visible:opacity-100 md:flex"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </SwipeToDeleteCard>
              );
            })}
          </div>
        )}
      </div>

      {user && addOpen && (
        <AddPasswordModal
          open={addOpen}
          userId={user.id}
          initialCategory={selectedCategory}
          onClose={() => setAddOpen(false)}
          onCreated={(cat) => {
            setSelectedCategory(cat);
            void loadPasswords();
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete entry?"
          message={`"${deleteTarget?.title ?? ''}" will be permanently deleted.`}
          loading={deleting}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </AppShell>
  );
}
