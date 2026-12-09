'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  closeOnBackdrop?: boolean;
  disableClose?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  closeOnBackdrop = true,
  disableClose = false,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      if (disableClose) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [disableClose, onClose]);

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onPointerDown={(e) => {
        if (!closeOnBackdrop || disableClose || !dialogRef.current) return;
        pressedOutsideRef.current = isOutside(e, dialogRef.current);
      }}
      onPointerUp={(e) => {
        if (!closeOnBackdrop || disableClose || !dialogRef.current) return;
        if (pressedOutsideRef.current && isOutside(e, dialogRef.current)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl border border-card-border bg-card p-0 text-on-card shadow-2xl md:m-auto md:max-w-lg md:rounded-2xl"
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          <div className="flex items-center justify-between border-b border-card-border px-5 py-4">
            <h1 id={titleId} className="text-lg font-semibold text-on-card">
              {title}
            </h1>
            <button
              type="button"
              onClick={onClose}
              disabled={disableClose}
              aria-label="Close dialog"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition hover:bg-card-hover hover:text-on-card disabled:opacity-40"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
            {children}
          </div>
        </div>
      )}
    </dialog>
  );
}
