'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/Modal';

export interface ParsedEnvEntry {
  key: string;
  value: string;
}

export interface ParseEnvResult {
  entries: ParsedEnvEntry[];
  skippedCount: number;
}

export function parseEnvText(input: string): ParseEnvResult {
  const lines = input.split(/\r?\n/);
  const map = new Map<string, string>();
  let skippedCount = 0;

  for (const rawLine of lines) {
    const trimmedStart = rawLine.trimStart();
    if (trimmedStart === '' || trimmedStart.startsWith('#')) {
      continue;
    }

    const line = trimmedStart.startsWith('export ')
      ? trimmedStart.slice('export '.length)
      : rawLine;

    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) {
      skippedCount++;
      continue;
    }

    const key = line.slice(0, eqIdx).trim();
    if (!key || /\s/.test(key)) {
      skippedCount++;
      continue;
    }

    let value = line.slice(eqIdx + 1);
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    // Last one wins if the same key appears twice in pasted text
    map.set(key, value);
  }

  const entries: ParsedEnvEntry[] = Array.from(map.entries()).map(
    ([key, value]) => ({ key, value })
  );

  return { entries, skippedCount };
}

interface AddFromCopyModalProps {
  open: boolean;
  existingKeys: Set<string>;
  onClose: () => void;
  onImport: (
    entries: ParsedEnvEntry[],
    duplicateStrategy: 'update' | 'skip'
  ) => void;
}

export function AddFromCopyModal({
  open,
  existingKeys,
  onClose,
  onImport,
}: AddFromCopyModalProps) {
  const [text, setText] = useState('');
  const [duplicateKeys, setDuplicateKeys] = useState<string[] | null>(null);
  const dupDialogRef = useRef<HTMLDialogElement>(null);
  const dupTitleId = useId();

  useEffect(() => {
    if (!open) {
      setText('');
      setDuplicateKeys(null);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dupDialogRef.current;
    if (!dialog) return;

    if (duplicateKeys && !dialog.open) {
      dialog.showModal();
    } else if (!duplicateKeys && dialog.open) {
      dialog.close();
    }
  }, [duplicateKeys]);

  useEffect(() => {
    const dialog = dupDialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
      setDuplicateKeys(null);
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, []);

  const { entries, skippedCount } = useMemo(() => parseEnvText(text), [text]);

  const handleAddClick = () => {
    if (entries.length === 0) return;

    const conflicts = entries
      .map((e) => e.key)
      .filter((k) => existingKeys.has(k));

    if (conflicts.length > 0) {
      setDuplicateKeys(conflicts);
      return;
    }

    onImport(entries, 'skip');
    onClose();
  };

  const handleResolveDuplicates = (strategy: 'update' | 'skip') => {
    setDuplicateKeys(null);
    onImport(entries, strategy);
    onClose();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Add from Copy"
        disableClose={Boolean(duplicateKeys)}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Paste your variables below, one per line as KEY=VALUE.
          </p>

          <div>
            <textarea
              rows={8}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'KEY_1=VALUE_1\nKEY_2=VALUE_2\nKEY_3=VALUE_3'}
              aria-label="Paste environment variables"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              inputMode="text"
              className="w-full resize-y rounded-xl border border-card-border bg-raised px-3.5 py-3 font-mono text-base text-on-card placeholder:text-muted focus:border-accent focus:outline-none"
            />

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
              <span>
                {entries.length}{' '}
                {entries.length === 1 ? 'variable' : 'variables'} found
              </span>
              {skippedCount > 0 && (
                <span className="text-warning">
                  {skippedCount} {skippedCount === 1 ? 'line' : 'lines'} skipped
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={handleAddClick}
              className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover disabled:opacity-40"
            >
              Add variables
            </button>
          </div>
        </div>
      </Modal>

      <dialog
        ref={dupDialogRef}
        aria-labelledby={dupTitleId}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-card-border bg-card p-6 text-on-card shadow-2xl"
      >
        {duplicateKeys && (
          <div>
            <h1 id={dupTitleId} className="text-lg font-semibold text-on-card">
              Duplicate keys found
            </h1>
            <p className="mt-2 break-words text-sm text-muted">
              These keys already exist: {duplicateKeys.join(', ')}. What do you
              want to do?
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDuplicateKeys(null)}
                className="rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-medium text-on-card transition hover:border-accent/50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleResolveDuplicates('skip')}
                className="rounded-xl border border-card-border bg-raised px-4 py-2.5 text-sm font-semibold text-accent transition hover:border-accent/50"
              >
                Skip duplicates
              </button>
              <button
                type="button"
                onClick={() => handleResolveDuplicates('update')}
                className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-lime transition hover:bg-accent-hover"
              >
                Update values
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
