'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';

interface SwipeToDeleteCardProps {
  children: ReactNode;
  onRequestDelete: () => void;
  deleteLabel?: string;
}

const REVEAL_WIDTH = 88;

export function SwipeToDeleteCard({
  children,
  onRequestDelete,
  deleteLabel = 'Delete',
}: SwipeToDeleteCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const initialOffsetRef = useRef(0);
  const horizontalLockRef = useRef<boolean | null>(null);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    initialOffsetRef.current = offsetX;
    horizontalLockRef.current = null;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const dx = e.touches[0].clientX - startXRef.current;
    const dy = e.touches[0].clientY - startYRef.current;

    if (horizontalLockRef.current === null) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        horizontalLockRef.current = Math.abs(dx) > Math.abs(dy);
      } else {
        return;
      }
    }

    if (!horizontalLockRef.current) return;

    const next = Math.min(0, Math.max(-REVEAL_WIDTH, initialOffsetRef.current + dx));
    setOffsetX(next);
  };

  const handleTouchEnd = () => {
    setDragging(false);
    startXRef.current = null;
    startYRef.current = null;
    horizontalLockRef.current = null;

    setOffsetX((prev) => (prev < -REVEAL_WIDTH / 2 ? -REVEAL_WIDTH : 0));
  };

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Only the red Delete action is behind the card, visible only when swiped */}
      {offsetX < 0 && (
        <div className="absolute inset-y-0 right-0 flex w-[88px] items-stretch justify-end bg-danger md:hidden">
          <button
            type="button"
            onClick={() => {
              setOffsetX(0);
              onRequestDelete();
            }}
            aria-label={deleteLabel}
            className="flex w-full flex-col items-center justify-center gap-1 text-xs font-semibold text-on-silver"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative z-10"
      >
        {children}
      </div>
    </div>
  );
}
