import type { LucideIcon } from 'lucide-react';
import { FileText, KeyRound } from 'lucide-react';

export interface NavModule {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

/**
 * Navigation modules for MEH.
 * Add new modules here in future phases to automatically include them
 * in both the desktop sidebar and mobile bottom tab bar.
 */
export const NAV_MODULES: NavModule[] = [
  {
    id: 'documents',
    label: 'Documents',
    href: '/documents',
    icon: FileText,
  },
  {
    id: 'passwords',
    label: 'Passwords',
    href: '/passwords',
    icon: KeyRound,
  },
];
