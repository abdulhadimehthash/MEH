'use client';

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { Check, AlertCircle, X } from 'lucide-react';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (
    message: string,
    options?: {
      variant?: 'success' | 'error' | 'info';
      action?: ToastAction;
      durationMs?: number;
    }
  ) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      options?: {
        variant?: 'success' | 'error' | 'info';
        action?: ToastAction;
        durationMs?: number;
      }
    ) => {
      const id = crypto.randomUUID();
      const variant = options?.variant ?? 'info';
      const durationMs = options?.durationMs ?? (options?.action ? 4500 : 2500);

      setToasts((prev) => [...prev.slice(-2), { id, message, variant, action: options?.action }]);

      window.setTimeout(() => {
        dismiss(id);
      }, durationMs);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex max-w-sm items-center gap-3 rounded-2xl border border-card-border bg-card px-4 py-3 text-sm text-on-card shadow-xl transition-all"
          >
            {toast.variant === 'success' && (
              <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            )}
            {toast.variant === 'error' && (
              <AlertCircle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
            )}
            <span className="flex-1">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-on-silver transition hover:opacity-90"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-muted transition hover:text-on-card"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
