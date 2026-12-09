'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Session, User } from '@supabase/supabase-js';
import { clearAllCaches } from '@/lib/cache';

const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  lock: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const pathname = usePathname();
  const router = useRouter();

  const hiddenAtRef = useRef<number | null>(null);
  const lockTimerRef = useRef<number | null>(null);

  const lock = useCallback(async () => {
    try {
      const { getSupabaseClient } = await import('@/lib/supabase');
      const supabase = getSupabaseClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut errors if client is uninitialized
    }
    clearAllCaches();
    setSession(null);
    router.replace('/');
  }, [router]);

  // Register PWA service worker in production; unregister on localhost to avoid stale dev chunks
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if (isLocalhost) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => void reg.unregister());
      });
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys.forEach((key) => void caches.delete(key));
        });
      }
      return;
    }

    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failed silently
    });
  }, []);

  // Lazily load Supabase client: defer on '/' via requestIdleCallback so first paint is instant
  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    const initAuth = async () => {
      const { getSupabaseClient, validateSupabaseEnv } = await import('@/lib/supabase');
      const missingEnv = validateSupabaseEnv();
      if (missingEnv.length > 0) {
        if (mounted) setLoading(false);
        return;
      }

      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      setSession(data.session ?? null);
      setLoading(false);

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession ?? null);
        setLoading(false);
      });
      unsubscribe = () => subscription.unsubscribe();
    };

    if (pathname === '/') {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        const idleId = window.requestIdleCallback(() => {
          void initAuth();
        });
        return () => {
          mounted = false;
          window.cancelIdleCallback(idleId);
          unsubscribe?.();
        };
      }
      const timerId = globalThis.setTimeout(() => {
        void initAuth();
      }, 1);
      return () => {
        mounted = false;
        globalThis.clearTimeout(timerId);
        unsubscribe?.();
      };
    }

    void initAuth();
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [pathname]);

  // Route protection: redirect to PIN screen when unauthenticated,
  // or into /dashboard when authenticated on /
  useEffect(() => {
    if (loading) return;

    if (!session && pathname !== '/') {
      router.replace('/');
    } else if (session && pathname === '/') {
      router.replace('/dashboard');
    }
  }, [loading, session, pathname, router]);

  // Auto-lock if hidden/in background for more than 5 minutes
  useEffect(() => {
    if (!session) return;

    const clearLockTimer = () => {
      if (lockTimerRef.current !== null) {
        window.clearTimeout(lockTimerRef.current);
        lockTimerRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        clearLockTimer();
        lockTimerRef.current = window.setTimeout(() => {
          void lock();
        }, AUTO_LOCK_MS);
      } else if (document.visibilityState === 'visible') {
        clearLockTimer();
        if (hiddenAtRef.current !== null) {
          const elapsed = Date.now() - hiddenAtRef.current;
          hiddenAtRef.current = null;
          if (elapsed > AUTO_LOCK_MS) {
            void lock();
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearLockTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [session, lock]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        lock,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
