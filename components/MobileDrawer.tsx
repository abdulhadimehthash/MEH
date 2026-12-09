'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Lock, X } from 'lucide-react';
import { NAV_MODULES } from '@/config/nav';

interface MobileDrawerProps {
  open: boolean;
  visible: boolean;
  pathname: string;
  onClose: () => void;
  onLock: () => void;
}

export function MobileDrawer({
  open,
  visible,
  pathname,
  onClose,
  onLock,
}: MobileDrawerProps) {
  const drawerDialogRef = useRef<HTMLDialogElement>(null);
  const drawerPanelRef = useRef<HTMLElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    const dialog = drawerDialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = drawerDialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onClose]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    const panel = drawerPanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    if (
      e.clientX > rect.right ||
      e.clientX < rect.left ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      onClose();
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
      onClose();
    }
  };

  return (
    <dialog
      ref={drawerDialogRef}
      aria-label="Navigation menu"
      onClick={handleBackdropClick}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-on-card md:hidden"
    >
      {open && (
        <nav
          ref={drawerPanelRef}
          aria-label="Mobile navigation"
          onTouchStart={handleDrawerTouchStart}
          onTouchEnd={handleDrawerTouchEnd}
          style={{
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`flex h-full w-[80vw] max-w-[320px] flex-col border-r border-card-border bg-card pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-[max(1rem,env(safe-area-inset-top,0px))] text-on-card shadow-2xl ${
            visible ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-card-border px-5 py-4">
            <span className="text-xl font-semibold tracking-[0.26em] text-accent">
              MEH
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              autoFocus
              className="flex h-10 w-10 items-center justify-center rounded-xl text-muted transition hover:bg-card-hover hover:text-on-card"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
            {NAV_MODULES.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={onClose}
                  className={`flex min-h-[48px] items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition ${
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
          </div>

          <div className="border-t border-card-border px-3 pt-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onLock();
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
  );
}
