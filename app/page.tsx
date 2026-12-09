'use client';

import { useAuth } from '@/components/AuthProvider';
import { LockScreen } from '@/components/LockScreen';

export default function HomePage() {
  const { loading, session } = useAuth();

  if (loading || session) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <div className="h-24 w-64 animate-pulse rounded-2xl border border-card-border bg-card" />
      </main>
    );
  }

  return <LockScreen />;
}
