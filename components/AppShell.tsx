'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Lock, Menu, Plus } from 'lucide-react';
import { NAV_MODULES } from '@/config/nav';
import { useAuth } from '@/components/AuthProvider';

const MobileDrawer = dynamic(
  () => import('@/components/MobileDrawer').then((m) => m.MobileDrawer),
  { ssr: false }
);

interface AppShellProps {
  title: string;
  backHref?: string;
  onAdd?: () => void;
  addLabel?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  title,
  backHref,
  onAdd,
  addLabel = 'Add',
  headerRight,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { lock, session, loading } = useAuth();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);

  const openDrawer = useCallback(() => {
    setDrawerOpen(true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setDrawerVisible(true);
      });
    });
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerVisible(false);
    window.setTimeout(() => {
      setDrawerOpen(false);
    }, 200);
  }, []);

  useEffect(() => {
    setDrawerVisible(false);
    setDrawerOpen(false);
  }, [pathname]);

  if (loading || !session) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="h-16 w-48 animate-pulse rounded-2xl border border-card-border bg-card" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop fixed charcoal left sidebar (>=768px) */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:border-r md:border-card-border md:bg-card md:text-on-card">
        <div className="flex items-center gap-3 border-b border-card-border px-6 py-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-bold tracking-wider text-on-lime">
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
                className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition ${
                  active
                    ? 'bg-accent text-on-lime'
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
        <main
          className={`w-full flex-1 px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] md:px-8 md:py-8 ${
            onAdd ? 'pb-24 md:pb-8' : 'pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] md:pb-8'
          }`}
        >
          {/* Pinned top header card */}
          <header className="sticky top-[max(0.75rem,env(safe-area-inset-top,0px))] z-20 mb-5 flex items-center justify-between gap-3 rounded-2xl border border-card-border bg-card px-4 py-3 text-on-card shadow-lg md:static md:mb-6 md:px-5 md:py-4">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile hamburger button (<768px) */}
              <button
                type="button"
                onClick={openDrawer}
                aria-label="Open menu"
                aria-expanded={drawerOpen}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-on-card transition hover:border-accent/50 md:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              {backHref && (
                <Link
                  href={backHref}
                  aria-label="Back"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-card-border bg-raised text-on-card transition hover:border-accent/50"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}

              <h1 className="truncate text-lg font-semibold text-on-card md:text-xl">
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {headerRight}
              {onAdd && (
                <button
                  type="button"
                  onClick={onAdd}
                  className="hidden items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-lime transition hover:bg-accent-hover md:inline-flex"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{addLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void lock()}
                aria-label="Lock app"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-raised text-on-card transition hover:border-accent/50 md:hidden"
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
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-on-lime shadow-2xl transition hover:bg-accent-hover active:scale-95 md:hidden"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {drawerOpen && (
        <MobileDrawer
          open={drawerOpen}
          visible={drawerVisible}
          pathname={pathname}
          onClose={closeDrawer}
          onLock={() => void lock()}
        />
      )}
    </div>
  );
}
