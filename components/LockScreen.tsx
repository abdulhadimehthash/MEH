'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Delete, Lock } from 'lucide-react';
import { prefetchAllData } from '@/lib/cache';

const MEH_EMAIL =
  process.env.NEXT_PUBLIC_MEH_EMAIL || 'hadimehthashrobotics@gmail.com';

const PIN_LENGTH = 6;
const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

const KEYPAD_LAYOUT: Array<string | 'empty' | 'backspace'> = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'empty',
  '0',
  'backspace',
];

function classifyLoginError(err: unknown): { message: string; isWrongPin: boolean } {
  if (!err || typeof err !== 'object') {
    return { message: "Can't reach server", isWrongPin: false };
  }

  const e = err as { code?: string; message?: string; status?: number; name?: string };
  const code = (e.code ?? '').toLowerCase();
  const msg = (e.message ?? '').toLowerCase();

  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return { message: 'Wrong PIN', isWrongPin: true };
  }

  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return { message: 'Email not confirmed', isWrongPin: false };
  }

  if (
    msg.includes('api key') ||
    msg.includes('apikey') ||
    msg.includes('invalid jwt') ||
    code === 'invalid_api_key'
  ) {
    return { message: 'Invalid API key', isWrongPin: false };
  }

  if (
    e instanceof TypeError ||
    e.name === 'AuthRetryableFetchError' ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    e.status === 0
  ) {
    return { message: "Can't reach server", isWrongPin: false };
  }

  return { message: e.message || "Can't reach server", isWrongPin: false };
}

export function LockScreen() {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const shakeTimerRef = useRef<number | null>(null);
  const supabasePromiseRef = useRef<Promise<typeof import('@/lib/supabase')> | null>(null);

  const isLockedOut = cooldown > 0;
  const inputDisabled = submitting || isLockedOut;

  const loadSupabaseModule = useCallback(() => {
    if (!supabasePromiseRef.current) {
      supabasePromiseRef.current = import('@/lib/supabase');
    }
    return supabasePromiseRef.current;
  }, []);

  // Preload Supabase lazily after first paint via requestIdleCallback
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(() => {
        void loadSupabaseModule().then((m) => m.validateSupabaseEnv());
      });
      return () => window.cancelIdleCallback(id);
    }
    const timer = globalThis.setTimeout(() => {
      void loadSupabaseModule().then((m) => m.validateSupabaseEnv());
    }, 50);
    return () => globalThis.clearTimeout(timer);
  }, [loadSupabaseModule]);

  // Countdown timer when locked out after 5 wrong attempts
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldown((prev) => {
        const next = prev - 1;
        if (next <= 0) {
          setAttempts(0);
          setErrorMsg(null);
        }
        return next;
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  const triggerShake = useCallback(() => {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
    });
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = window.setTimeout(() => {
      setShaking(false);
    }, 420);
  }, []);

  const submitPin = useCallback(
    async (fullPin: string) => {
      const { getSupabaseClient, validateSupabaseEnv } = await loadSupabaseModule();
      const missingEnv = validateSupabaseEnv();
      if (missingEnv.length > 0) {
        console.error('Login blocked due to missing environment variables:', missingEnv);
        setErrorMsg('App is not configured');
        setPin('');
        triggerShake();
        return;
      }

      setSubmitting(true);
      setErrorMsg(null);

      try {
        const supabase = getSupabaseClient();
        const { error } = await supabase.auth.signInWithPassword({
          email: MEH_EMAIL,
          password: fullPin,
        });

        if (error) {
          console.error('Supabase login error for', MEH_EMAIL, error);
          const classified = classifyLoginError(error);
          setPin('');
          triggerShake();

          if (classified.isWrongPin) {
            const nextAttempts = attempts + 1;
            setAttempts(nextAttempts);
            if (nextAttempts >= MAX_ATTEMPTS) {
              setCooldown(LOCKOUT_SECONDS);
              setErrorMsg(`Too many attempts. Wait ${LOCKOUT_SECONDS}s`);
            } else {
              setErrorMsg('Wrong PIN');
            }
          } else {
            setErrorMsg(classified.message);
          }
          return;
        }

        setAttempts(0);
        void prefetchAllData();
        router.replace('/dashboard');
      } catch (err) {
        console.error('Unexpected login error:', err);
        const classified = classifyLoginError(err);
        setPin('');
        setErrorMsg(classified.message);
        triggerShake();
      } finally {
        setSubmitting(false);
      }
    },
    [attempts, loadSupabaseModule, router, triggerShake]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (inputDisabled) return;
      if (pin.length >= PIN_LENGTH) return;
      setErrorMsg(null);

      // Start loading Supabase on first digit if idle callback hasn't fired yet
      void loadSupabaseModule();

      const next = pin + digit;
      setPin(next);
      if (next.length === PIN_LENGTH) {
        void submitPin(next);
      }
    },
    [inputDisabled, loadSupabaseModule, pin, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (inputDisabled) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  }, [inputDisabled]);

  // Keyboard support on desktop (0-9 and Backspace)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleBackspace]);

  return (
    <main
      aria-label="Unlock MEH"
      style={{
        backgroundColor: '#0E0E14',
        backgroundImage:
          'radial-gradient(ellipse 80% 45% at 50% 0%, rgba(216, 248, 120, 0.10), transparent 70%)',
      }}
      className="fixed inset-0 flex h-dvh w-screen flex-col items-center justify-center overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] pt-[max(1.5rem,env(safe-area-inset-top,0px))] text-on-card"
    >
      <div className="flex w-full max-w-[380px] flex-col items-center">
        {/* Lock icon + Wordmark */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-card-border bg-card text-accent">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-semibold tracking-[0.26em] text-on-card md:text-4xl">
            MEH
          </h1>
          <p className="mt-2 text-sm text-muted">Enter your 6-digit PIN</p>
        </div>

        {/* 6 PIN dots (active dots are lime) */}
        <div
          className={`mb-4 flex items-center justify-center gap-4 ${
            shaking ? 'animate-pin-shake' : ''
          }`}
          role="status"
          aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, index) => {
            const filled = index < pin.length;
            return (
              <span
                key={index}
                className={`h-3.5 w-3.5 rounded-full border transition-all duration-150 ${
                  filled
                    ? 'scale-110 border-accent bg-accent'
                    : 'border-card-border bg-transparent'
                }`}
              />
            );
          })}
        </div>

        {/* Status / error message with reserved height */}
        <div className="mb-7 flex min-h-6 items-center justify-center text-center text-sm">
          {isLockedOut ? (
            <span className="font-medium text-warning">
              Locked for {cooldown}s
            </span>
          ) : submitting ? (
            <span className="text-muted">Unlocking…</span>
          ) : errorMsg ? (
            <span className="font-medium text-danger">{errorMsg}</span>
          ) : (
            <span className="sr-only">Ready for PIN entry</span>
          )}
        </div>

        {/* Numeric keypad */}
        <div className="grid w-full grid-cols-3 gap-3.5 md:gap-4">
          {KEYPAD_LAYOUT.map((key, idx) => {
            if (key === 'empty') {
              return <div key={`empty-${idx}`} aria-hidden="true" />;
            }

            if (key === 'backspace') {
              return (
                <button
                  key="backspace"
                  type="button"
                  onClick={handleBackspace}
                  disabled={inputDisabled || pin.length === 0}
                  aria-label="Backspace"
                  className="mx-auto flex h-16 w-full items-center justify-center rounded-2xl border border-card-border bg-card text-on-card transition hover:border-accent/50 hover:bg-card-hover active:scale-95 disabled:opacity-40 md:h-[88px] md:w-[88px] md:rounded-full"
                >
                  <Delete className="h-5 w-5 md:h-6 md:w-6" aria-hidden="true" />
                </button>
              );
            }

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                disabled={inputDisabled}
                className="mx-auto flex h-16 w-full items-center justify-center rounded-2xl border border-card-border bg-card text-xl font-medium text-on-card transition hover:border-accent/50 hover:bg-card-hover active:scale-95 disabled:opacity-40 md:h-[88px] md:w-[88px] md:rounded-full md:text-2xl"
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
