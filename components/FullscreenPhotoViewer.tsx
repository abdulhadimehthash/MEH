'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface ViewerPhoto {
  id: string;
  url: string;
}

interface FullscreenPhotoViewerProps {
  photos: ViewerPhoto[];
  initialIndex: number;
  open: boolean;
  onClose: () => void;
}

export function FullscreenPhotoViewer({
  photos,
  initialIndex,
  open,
  onClose,
}: FullscreenPhotoViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const touchStartXRef = useRef<number | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, photos.length - 1)));
      setScale(1);
    }
  }, [open, initialIndex, photos.length]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const goPrev = useCallback(() => {
    setScale(1);
    setIndex((prev) => (prev > 0 ? prev - 1 : prev));
  }, []);

  const goNext = useCallback(() => {
    setScale(1);
    setIndex((prev) => (prev < photos.length - 1 ? prev + 1 : prev));
  }, [photos.length]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, goPrev, goNext, onClose]);

  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches);
      pinchStartScaleRef.current = scale;
      touchStartXRef.current = null;
    } else if (e.touches.length === 1 && scale === 1) {
      touchStartXRef.current = e.touches[0].clientX;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current !== null) {
      const dist = getTouchDistance(e.touches);
      const nextScale = Math.min(3, Math.max(1, pinchStartScaleRef.current * (dist / pinchStartDistRef.current)));
      setScale(nextScale);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    pinchStartDistRef.current = null;
    if (touchStartXRef.current !== null && e.changedTouches.length === 1 && scale === 1) {
      const dx = e.changedTouches[0].clientX - touchStartXRef.current;
      if (dx > 50) {
        goPrev();
      } else if (dx < -50) {
        goNext();
      }
    }
    touchStartXRef.current = null;
  };

  const currentPhoto = photos[index];

  return (
    <dialog
      ref={dialogRef}
      aria-label="Photo viewer"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#050507] p-0 text-on-card"
    >
      {open && currentPhoto && (
        <div
          className="relative flex h-full w-full flex-col select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {/* Top controls */}
          <div className="z-20 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3">
            <span className="rounded-xl border border-card-border bg-card/90 px-3 py-1.5 text-xs font-medium text-on-card">
              {index + 1} / {photos.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScale((s) => (s > 1 ? 1 : 2))}
                aria-label={scale > 1 ? 'Zoom out' : 'Zoom in'}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-card/90 text-on-card transition hover:border-accent/40"
              >
                {scale > 1 ? (
                  <ZoomOut className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <ZoomIn className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close photo viewer"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-card-border bg-card/90 text-on-card transition hover:border-accent/40"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Main image area */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 pb-8">
            {index > 0 && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous photo"
                className="absolute left-3 z-20 hidden h-11 w-11 items-center justify-center rounded-full border border-card-border bg-card/85 text-on-card transition hover:border-accent/40 md:flex"
              >
                <ChevronLeft className="h-6 w-6" aria-hidden="true" />
              </button>
            )}

            <img
              src={currentPhoto.url}
              alt={`Document photo ${index + 1}`}
              onDoubleClick={() => setScale((s) => (s > 1 ? 1 : 2))}
              style={{
                transform: `scale(${scale})`,
                transition: 'transform 180ms ease-out',
                touchAction: scale > 1 ? 'pinch-zoom pan-x pan-y' : 'pan-y',
              }}
              className="max-h-full max-w-full rounded-xl object-contain"
            />

            {index < photos.length - 1 && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next photo"
                className="absolute right-3 z-20 hidden h-11 w-11 items-center justify-center rounded-full border border-card-border bg-card/85 text-on-card transition hover:border-accent/40 md:flex"
              >
                <ChevronRight className="h-6 w-6" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
