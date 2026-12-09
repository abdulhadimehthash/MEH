'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ChevronRight,
  Clock,
  FileText,
  KeyRound,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { NAV_MODULES } from '@/config/nav';
import {
  readCache,
  writeCache,
  type CachedDashboard,
} from '@/lib/cache';
import { getSupabaseClient } from '@/lib/supabase';

const AddDocumentModal = dynamic(
  () => import('@/components/AddDocumentModal').then((m) => m.AddDocumentModal),
  { ssr: false }
);

const AddPasswordModal = dynamic(
  () => import('@/components/AddPasswordModal').then((m) => m.AddPasswordModal),
  { ssr: false }
);

export default function DashboardPage() {
  const { user, session } = useAuth();

  const initialCache = readCache<CachedDashboard>('dashboard');
  const [docCount, setDocCount] = useState(initialCache?.docCount ?? 0);
  const [passwordCount, setPasswordCount] = useState(
    initialCache?.passwordCount ?? 0
  );
  const [recentItems, setRecentItems] = useState(
    initialCache?.recentItems ?? []
  );
  const [loading, setLoading] = useState(!initialCache);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [addDocOpen, setAddDocOpen] = useState(false);
  const [addPasswordOpen, setAddPasswordOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!session) return;
    if (!readCache<CachedDashboard>('dashboard')) {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const supabase = getSupabaseClient();

      const [docsCountRes, pwCountRes, docsRecentRes, pwRecentRes] =
        await Promise.all([
          supabase.from('documents').select('id', { count: 'exact', head: true }),
          supabase.from('passwords').select('id', { count: 'exact', head: true }),
          supabase
            .from('documents')
            .select('id, name, created_at')
            .order('created_at', { ascending: false })
            .limit(5),
          supabase
            .from('passwords')
            .select('id, title, created_at')
            .order('created_at', { ascending: false })
            .limit(5),
        ]);

      if (docsCountRes.error) throw new Error(docsCountRes.error.message);
      if (pwCountRes.error) throw new Error(pwCountRes.error.message);
      if (docsRecentRes.error) throw new Error(docsRecentRes.error.message);
      if (pwRecentRes.error) throw new Error(pwRecentRes.error.message);

      const nextDocCount = docsCountRes.count ?? 0;
      const nextPwCount = pwCountRes.count ?? 0;

      const docItems = (docsRecentRes.data ?? []).map((d) => ({
        id: d.id as string,
        name: d.name as string,
        type: 'Document' as const,
        href: `/documents/view?id=${d.id}`,
        createdAt: d.created_at as string,
      }));

      const pwItems = (pwRecentRes.data ?? []).map((p) => ({
        id: p.id as string,
        name: p.title as string,
        type: 'Password' as const,
        href: '/passwords',
        createdAt: p.created_at as string,
      }));

      const merged = [...docItems, ...pwItems]
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
        .slice(0, 5);

      setDocCount(nextDocCount);
      setPasswordCount(nextPwCount);
      setRecentItems(merged);
      writeCache('dashboard', {
        docCount: nextDocCount,
        passwordCount: nextPwCount,
        recentItems: merged,
      });
    } catch (err) {
      if (!readCache<CachedDashboard>('dashboard')) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load dashboard.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

  const shortcutModules = NAV_MODULES.filter((m) => m.id !== 'dashboard');

  return (
    <AppShell title="Dashboard">
      <div className="space-y-4">
        {/* Greeting card */}
        <section className="rounded-2xl border border-card-border bg-card p-5 text-on-card shadow-lg">
          <p className="text-xs font-medium uppercase tracking-wider text-muted">
            {todayLabel}
          </p>
          <h2 className="mt-1 text-2xl font-semibold text-on-card">
            Welcome back
          </h2>
        </section>

        {/* Quick actions */}
        <section
          aria-label="Quick actions"
          className="grid grid-cols-2 gap-3"
        >
          <button
            type="button"
            onClick={() => setAddDocOpen(true)}
            className="flex items-center justify-center gap-2 rounded-2xl bg-accent px-4 py-3.5 text-sm font-semibold text-on-lime shadow-lg transition hover:bg-accent-hover active:scale-[0.99]"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add document</span>
          </button>

          <button
            type="button"
            onClick={() => setAddPasswordOpen(true)}
            className="flex items-center justify-center gap-2 rounded-2xl border border-card-border bg-card px-4 py-3.5 text-sm font-semibold text-on-card shadow-lg transition hover:bg-card-hover active:scale-[0.99]"
          >
            <Plus className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>Add password</span>
          </button>
        </section>

        {errorMsg ? (
          <div className="rounded-2xl border border-card-border bg-card p-8 text-center text-on-card shadow-lg">
            <p className="text-sm text-danger">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <>
            {/* Two stat cards */}
            <section
              aria-label="Vault statistics"
              className="grid grid-cols-2 gap-3 md:gap-4"
            >
              {loading ? (
                <>
                  <div className="h-28 animate-pulse rounded-2xl border border-card-border bg-card" />
                  <div className="h-28 animate-pulse rounded-2xl border border-card-border bg-card" />
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-card-border bg-card p-5 text-on-card shadow-lg">
                    <div className="flex items-center justify-between text-muted">
                      <span className="text-xs font-medium uppercase tracking-wider">
                        Documents
                      </span>
                      <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-3xl font-semibold text-on-card">
                      {docCount}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-card-border bg-card p-5 text-on-card shadow-lg">
                    <div className="flex items-center justify-between text-muted">
                      <span className="text-xs font-medium uppercase tracking-wider">
                        Passwords
                      </span>
                      <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-3xl font-semibold text-on-card">
                      {passwordCount}
                    </p>
                  </div>
                </>
              )}
            </section>

            {/* Module shortcut cards from config/nav.ts */}
            <section aria-label="Modules">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-3">
                {shortcutModules.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <Link
                      key={mod.id}
                      href={mod.href}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-card-border bg-card p-4 text-on-card shadow-lg transition hover:bg-card-hover"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-accent">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <span className="truncate text-sm font-semibold text-on-card">
                          {mod.label}
                        </span>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted"
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>

            {/* Recently added card */}
            <section className="rounded-2xl border border-card-border bg-card p-5 text-on-card shadow-lg">
              <div className="mb-4 flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                <h3 className="text-base font-semibold text-on-card">
                  Recently added
                </h3>
              </div>

              {loading ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-14 animate-pulse rounded-xl border border-card-border bg-raised"
                    />
                  ))}
                </div>
              ) : recentItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <p className="text-sm font-medium text-on-card">
                    Nothing added yet
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Use the quick actions above to add your first document or password.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-card-border">
                  {recentItems.map((item) => (
                    <li key={`${item.type}-${item.id}`}>
                      <Link
                        href={item.href}
                        className="flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-card-hover"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-accent">
                            {item.type === 'Document' ? (
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <KeyRound className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-on-card">
                              {item.name}
                            </p>
                            <p className="text-xs text-muted">{item.type}</p>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs text-muted">
                          {formatDate(item.createdAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>

      {user && addDocOpen && (
        <AddDocumentModal
          open={addDocOpen}
          userId={user.id}
          onClose={() => setAddDocOpen(false)}
          onCreated={() => void loadDashboard()}
        />
      )}

      {user && addPasswordOpen && (
        <AddPasswordModal
          open={addPasswordOpen}
          userId={user.id}
          initialCategory="personal"
          onClose={() => setAddPasswordOpen(false)}
          onCreated={() => void loadDashboard()}
        />
      )}
    </AppShell>
  );
}
