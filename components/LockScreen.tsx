'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Delete, Lock } from 'lucide-react';
import { getMehEmail, getSupabaseClient } from '@/lib/supabase';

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

export function LockScreen() {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const shakeTimerRef = useRef<number | null>(null);

  const isLockedOut = cooldown > 0;
  const inputDisabled = submitting || isLockedOut;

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
      const email = getMehEmail();
      if (!email) {
        setErrorMsg('Missing NEXT_PUBLIC_MEH_EMAIL configuration');
        setPin('');
        triggerShake();
        return;
      }

      setSubmitting(true);
      setErrorMsg(null);

      try {
        const supabase = getSupabaseClient();
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password: fullPin,
        });

        if (error) {
          const nextAttempts = attempts + 1;
          setAttempts(nextAttempts);
          setPin('');
          triggerShake();

          if (nextAttempts >= MAX_ATTEMPTS) {
            setCooldown(LOCKOUT_SECONDS);
            setErrorMsg(`Too many attempts. Wait ${LOCKOUT_SECONDS}s`);
          } else {
            setErrorMsg('Wrong PIN');
          }
          return;
        }

        setAttempts(0);
        router.replace('/documents');
      } catch {
        setPin('');
        setErrorMsg('Connection error. Try again.');
        triggerShake();
      } finally {
        setSubmitting(false);
      }
    },
    [attempts, router, triggerShake]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (inputDisabled) return;
      setErrorMsg(null);

      setPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          void submitPin(next);
        }
        return next;
      });
    },
    [inputDisabled, submitPin]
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
    <main className="flex min-h-dvh w-full items-center justify-center px-4 py-8">
      <section
        aria-label="Unlock MEH"
        className="w-full max-w-sm rounded-2xl border border-card-border bg-card p-8 text-on-card shadow-2xl"
      >
        {/* Wordmark */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-card-border bg-card-hover text-accent">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-[0.2em] text-on-card">MEH</h1>
          <p className="mt-1 text-sm text-muted">Enter your 6-digit PIN</p>
        </div>

        {/* 6 PIN dots */}
        <div
          className={`mb-4 flex items-center justify-center gap-3.5 ${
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
        <div className="mb-6 flex min-h-6 items-center justify-center text-center text-sm">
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
        <div className="grid grid-cols-3 gap-3">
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
                  className="flex h-16 items-center justify-center rounded-2xl border border-card-border bg-card-hover text-on-card transition hover:border-accent/40 active:scale-95 disabled:opacity-40"
                >
                  <Delete className="h-5 w-5" aria-hidden="true" />
                </button>
              );
            }

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                disabled={inputDisabled}
                className="flex h-16 items-center justify-center rounded-2xl border border-card-border bg-card-hover text-xl font-medium text-on-card transition hover:border-accent/40 active:scale-95 disabled:opacity-40"
              >
                {key}
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
