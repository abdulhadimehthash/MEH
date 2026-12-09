'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Lock, Plus } from 'lucide-react';
import { NAV_MODULES } from '@/config/nav';
import { useAuth } from '@/components/AuthProvider';

interface AppShellProps {
  title: string;
  onAdd?: () => void;
  addLabel?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  title,
  onAdd,
  addLabel = 'Add',
  headerRight,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { lock, session, loading } = useAuth();

  if (loading || !session) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="h-16 w-48 animate-pulse rounded-2xl border border-card-border bg-card" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop fixed black left sidebar (>=768px) */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:border-r md:border-card-border md:bg-card md:text-on-card">
        <div className="flex items-center gap-3 border-b border-card-border px-6 py-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-bold tracking-wider text-on-silver">
            M
          </div>
          <span className="text-lg font-semibold tracking-[0.2em] text-on-card">MEH</span>
        </div>

        <nav aria-label="Primary" className="flex-1 space-y-1.5 px-3 py-5">
          {NAV_MODULES.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                  active
                    ? 'bg-accent text-on-silver'
                    : 'text-muted hover:bg-card-hover hover:text-on-card'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-card-border p-3">
          <button
            type="button"
            onClick={() => void lock()}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-muted transition hover:bg-card-hover hover:text-on-card"
          >
            <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Lock</span>
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-h-dvh flex-1 flex-col md:pl-64">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 md:px-8 md:py-8">
          {/* Header card */}
          <header className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-card-border bg-card px-5 py-4 text-on-card shadow-lg">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold tracking-[0.2em] text-muted md:hidden">
                MEH
              </span>
              <span className="h-4 w-px bg-card-border md:hidden" aria-hidden="true" />
              <h1 className="text-lg font-semibold text-on-card md:text-xl">{title}</h1>
            </div>

            <div className="flex items-center gap-2">
              {headerRight}
              {onAdd && (
                <button
                  type="button"
                  onClick={onAdd}
                  className="hidden items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-silver transition hover:opacity-90 md:inline-flex"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{addLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void lock()}
                aria-label="Lock app"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-card-hover text-on-card transition hover:border-accent/40 md:hidden"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {children}
        </main>
      </div>

      {/* Mobile floating "+" add button */}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label={addLabel}
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-on-silver shadow-2xl transition active:scale-95 md:hidden"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {/* Mobile bottom tab bar (<768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-card-border bg-card px-4 pb-[max(0.65rem,env(safe-area-inset-bottom,0px))] pt-2 text-on-card md:hidden"
      >
        <div className="mx-auto flex max-w-md items-center justify-around gap-2">
          {NAV_MODULES.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-accent text-on-silver'
                    : 'text-muted hover:bg-card-hover hover:text-on-card'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
