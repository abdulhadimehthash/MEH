import type { LucideIcon } from 'lucide-react';
import { Braces, FileText, KeyRound, LayoutDashboard } from 'lucide-react';

export interface NavModule {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

/**
 * Navigation modules for MEH.
 * Add new modules here in future phases to automatically include them
 * in the desktop sidebar, mobile drawer, and dashboard shortcuts.
 */
export const NAV_MODULES: NavModule[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
  },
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
  {
    id: 'environment',
    label: 'Environment',
    href: '/environment',
    icon: Braces,
  },
];
