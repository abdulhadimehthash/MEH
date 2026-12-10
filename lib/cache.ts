'use client';

export interface CachedPhotoRow {
  id: string;
  storage_path: string;
  thumb_path: string | null;
  position: number;
}

export interface CachedDocumentItem {
  id: string;
  name: string;
  createdAt: string;
  photoCount: number;
  storagePaths: string[];
  thumbPath: string | null;
  thumbnailUrl: string | null;
}

export interface CachedPasswordEntry {
  id: string;
  category: 'personal' | 'work' | 'friends' | 'ventures';
  title: string;
  username: string;
  password: string;
  created_at: string;
}

export interface CachedDashboard {
  docCount: number;
  passwordCount: number;
  recentItems: Array<{
    id: string;
    name: string;
    type: 'Document' | 'Password';
    href: string;
    createdAt: string;
  }>;
}

export interface CachedEnvProject {
  id: string;
  name: string;
  position: number;
  created_at: string;
  varCount: number;
}

export interface CachedEnvVar {
  id: string;
  project_id: string;
  key: string;
  value: string;
  position: number;
}

interface SignedUrlCacheEntry {
  url: string;
  expiresAt: number;
}

const KEYS = {
  documents: 'meh_cache_documents_v1',
  passwords: 'meh_cache_passwords_v1',
  dashboard: 'meh_cache_dashboard_v1',
  signedUrls: 'meh_cache_signed_urls_v1',
  envProjects: 'meh_cache_env_projects_v1',
  envVarsByProject: 'meh_cache_env_vars_by_project_v1',
} as const;

const memoryCache = new Map<string, unknown>();

export function readCache<T>(key: keyof typeof KEYS): T | null {
  const storageKey = KEYS[key];
  if (memoryCache.has(storageKey)) {
    return memoryCache.get(storageKey) as T;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memoryCache.set(storageKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: keyof typeof KEYS, value: T): void {
  const storageKey = KEYS[key];
  memoryCache.set(storageKey, value);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllCaches(): void {
  memoryCache.clear();
  if (typeof window === 'undefined') return;
  try {
    Object.values(KEYS).forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

/**
 * Fetches signed URLs for the given storage paths using an in-memory + sessionStorage
 * cache, requesting only missing or near-expiry paths in a single createSignedUrls call.
 */
export async function getCachedSignedUrls(
  paths: string[],
  expiresInSeconds = 900
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const result = new Map<string, string>();
  if (uniquePaths.length === 0) return result;

  const now = Date.now();
  const cacheObj = readCache<Record<string, SignedUrlCacheEntry>>('signedUrls') ?? {};
  const missing: string[] = [];

  for (const path of uniquePaths) {
    const entry = cacheObj[path];
    if (entry && entry.expiresAt > now + 60_000) {
      result.set(path, entry.url);
    } else {
      missing.push(path);
    }
  }

  if (missing.length > 0) {
    const { getSupabaseClient } = await import('@/lib/supabase');
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from('documents')
      .createSignedUrls(missing, expiresInSeconds);

    if (!error && data) {
      const expiresAt = now + expiresInSeconds * 1000;
      for (const item of data) {
        if (item.path && item.signedUrl) {
          result.set(item.path, item.signedUrl);
          cacheObj[item.path] = { url: item.signedUrl, expiresAt };
        }
      }
      writeCache('signedUrls', cacheObj);
    }
  }

  return result;
}

/**
 * Prefetches Documents and Passwords in parallel right after login so the
 * initial dashboard and module pages render immediately.
 */
export async function prefetchAllData(): Promise<void> {
  try {
    const { getSupabaseClient } = await import('@/lib/supabase');
    const supabase = getSupabaseClient();

    const [docsRes, pwRes] = await Promise.all([
      supabase
        .from('documents')
        .select('id, name, created_at, document_photos(id, storage_path, thumb_path, position)')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('passwords')
        .select('id, category, title, username, password, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (!docsRes.error && docsRes.data) {
      const rows = docsRes.data as Array<{
        id: string;
        name: string;
        created_at: string;
        document_photos: CachedPhotoRow[];
      }>;

      const thumbPaths: string[] = [];
      const docThumbMap = new Map<string, string>();

      for (const row of rows) {
        const sorted = [...(row.document_photos ?? [])].sort(
          (a, b) => a.position - b.position
        );
        if (sorted.length > 0) {
          const thumb = sorted[0].thumb_path || sorted[0].storage_path;
          thumbPaths.push(thumb);
          docThumbMap.set(row.id, thumb);
        }
      }

      const urlMap = await getCachedSignedUrls(thumbPaths);
      const items: CachedDocumentItem[] = rows.map((row) => {
        const thumbPath = docThumbMap.get(row.id) ?? null;
        const allPaths: string[] = [];
        for (const p of row.document_photos ?? []) {
          allPaths.push(p.storage_path);
          if (p.thumb_path) allPaths.push(p.thumb_path);
        }
        return {
          id: row.id,
          name: row.name,
          createdAt: row.created_at,
          photoCount: row.document_photos?.length ?? 0,
          storagePaths: allPaths,
          thumbPath,
          thumbnailUrl: thumbPath ? urlMap.get(thumbPath) ?? null : null,
        };
      });

      writeCache('documents', items);
    }

    if (!pwRes.error && pwRes.data) {
      writeCache('passwords', pwRes.data as CachedPasswordEntry[]);
    }
  } catch {
    // Prefetch is best-effort
  }
}
