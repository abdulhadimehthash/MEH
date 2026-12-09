'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Lock, Menu, Plus, X } from 'lucide-react';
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

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const drawerDialogRef = useRef<HTMLDialogElement>(null);
  const drawerPanelRef = useRef<HTMLElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const openDrawer = useCallback(() => {
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerVisible(false);
    window.setTimeout(() => {
      setDrawerOpen(false);
    }, 200);
  }, []);

  // Sync native <dialog> top-layer modal with drawerOpen state
  useEffect(() => {
    const dialog = drawerDialogRef.current;
    if (!dialog) return;

    if (drawerOpen && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => {
        setDrawerVisible(true);
      });
    } else if (!drawerOpen && dialog.open) {
      dialog.close();
    }
  }, [drawerOpen]);

  // Close drawer on route change
  useEffect(() => {
    setDrawerVisible(false);
    setDrawerOpen(false);
  }, [pathname]);

  // Handle Escape key via native dialog cancel event
  useEffect(() => {
    const dialog = drawerDialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      closeDrawer();
    };

    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [closeDrawer]);

  if (loading || !session) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="h-16 w-48 animate-pulse rounded-2xl border border-card-border bg-card" />
      </div>
    );
  }

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    const panel = drawerPanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    if (e.clientX > rect.right || e.clientX < rect.left || e.clientY < rect.top || e.clientY > rect.bottom) {
      closeDrawer();
    }
  };

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (dx < -48 && Math.abs(dx) > Math.abs(dy)) {
      closeDrawer();
    }
  };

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
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-card-border bg-card-hover text-on-card transition hover:border-accent/40 md:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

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
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-on-silver shadow-2xl transition active:scale-95 md:hidden"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {/* Mobile slide-in navigation drawer (<768px) */}
      <dialog
        ref={drawerDialogRef}
        aria-label="Navigation menu"
        onClick={handleBackdropClick}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-on-card md:hidden"
      >
        {drawerOpen && (
          <nav
            ref={drawerPanelRef}
            aria-label="Mobile navigation"
            onTouchStart={handleDrawerTouchStart}
            onTouchEnd={handleDrawerTouchEnd}
            style={{
              transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`flex h-full w-[80vw] max-w-[320px] flex-col border-r border-card-border bg-card pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-[max(1rem,env(safe-area-inset-top,0px))] text-on-card shadow-2xl ${
              drawerVisible ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            {/* Top MEH wordmark + close */}
            <div className="flex items-center justify-between border-b border-card-border px-5 py-4">
              <span className="text-xl font-semibold tracking-[0.26em] text-on-card">
                MEH
              </span>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close menu"
                autoFocus
                className="flex h-10 w-10 items-center justify-center rounded-xl text-muted transition hover:bg-card-hover hover:text-on-card"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Module links from config/nav.ts */}
            <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
              {NAV_MODULES.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={closeDrawer}
                    className={`flex min-h-[48px] items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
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

            {/* Bottom Lock button */}
            <div className="border-t border-card-border px-3 pt-3">
              <button
                type="button"
                onClick={() => {
                  closeDrawer();
                  void lock();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-muted transition hover:bg-card-hover hover:text-on-card"
              >
                <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Lock</span>
              </button>
            </div>
          </nav>
        )}
      </dialog>
    </div>
  );
}
