import { auth } from './firebase.ts';

const STUDENT_TOKEN_KEY = 'dtc_student_session_token';
const TEACHER_TOKEN_KEY = 'dtc_teacher_session_token';

function readStoredToken(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStoredToken(key: string, token: string | null) {
  try {
    if (typeof window === 'undefined') return;
    if (token) window.localStorage.setItem(key, token);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

let inMemoryStudentToken: string | null = readStoredToken(STUDENT_TOKEN_KEY);
let inMemoryTeacherToken: string | null = readStoredToken(TEACHER_TOKEN_KEY);

export function setStudentSessionToken(token: string | null) {
  inMemoryStudentToken = token;
  writeStoredToken(STUDENT_TOKEN_KEY, token);
  if (token) {
    inMemoryTeacherToken = null;
    writeStoredToken(TEACHER_TOKEN_KEY, null);
  }
}

export function getStudentSessionToken(): string | null {
  return inMemoryStudentToken ?? readStoredToken(STUDENT_TOKEN_KEY);
}

export function setTeacherSessionToken(token: string | null) {
  inMemoryTeacherToken = token;
  writeStoredToken(TEACHER_TOKEN_KEY, token);
  if (token) {
    inMemoryStudentToken = null;
    writeStoredToken(STUDENT_TOKEN_KEY, null);
  }
}

export function getTeacherSessionToken(): string | null {
  return inMemoryTeacherToken ?? readStoredToken(TEACHER_TOKEN_KEY);
}

export async function getAuthToken(): Promise<string | null> {
  const teacherToken = getTeacherSessionToken();
  if (teacherToken) return teacherToken;
  const studentToken = getStudentSessionToken();
  if (studentToken) return studentToken;
  await auth.authStateReady();
  const user = auth.currentUser;
  if (user) {
    return user.getIdToken();
  }
  return null;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAuthToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function apiJson<T>(input: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(input, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

interface CachedPreviewEntry {
  blobUrl: string;
  blob: Blob;
  lastUsed: number;
}

const MAX_CACHE_ENTRIES = 24;
const previewCache = new Map<string, CachedPreviewEntry>();
const inFlightPreviewRequests = new Map<string, Promise<string>>();

function evictOldestIfNeeded() {
  while (previewCache.size > MAX_CACHE_ENTRIES) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, entry] of previewCache.entries()) {
      if (entry.lastUsed < oldestTime) {
        oldestTime = entry.lastUsed;
        oldestKey = key;
      }
    }
    if (!oldestKey) break;
    const removed = previewCache.get(oldestKey);
    previewCache.delete(oldestKey);
    if (removed) {
      URL.revokeObjectURL(removed.blobUrl);
    }
  }
}

export function evictCachedPreviewUrl(urlSubstring?: string): void {
  if (!urlSubstring) {
    for (const entry of previewCache.values()) {
      URL.revokeObjectURL(entry.blobUrl);
    }
    previewCache.clear();
    return;
  }
  for (const [key, entry] of previewCache.entries()) {
    if (key.includes(urlSubstring)) {
      previewCache.delete(key);
      URL.revokeObjectURL(entry.blobUrl);
    }
  }
}

export async function fetchCachedAuthedBlobUrl(url: string): Promise<string> {
  const cached = previewCache.get(url);
  if (cached) {
    cached.lastUsed = Date.now();
    return cached.blobUrl;
  }

  const existing = inFlightPreviewRequests.get(url);
  if (existing) return existing;

  const request = (async () => {
    try {
      const res = await apiFetch(url);
      if (!res.ok) throw new Error('Unable to preview file.');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      previewCache.set(url, { blobUrl, blob, lastUsed: Date.now() });
      evictOldestIfNeeded();
      return blobUrl;
    } finally {
      inFlightPreviewRequests.delete(url);
    }
  })();

  inFlightPreviewRequests.set(url, request);
  return request;
}

export function prefetchAuthedFile(url: string): void {
  if (previewCache.has(url) || inFlightPreviewRequests.has(url)) return;
  fetchCachedAuthedBlobUrl(url).catch(() => {
    // Silent background prefetch; errors will surface on explicit open
  });
}

export async function downloadAuthedFile(url: string, fallbackFileName: string): Promise<void> {
  const cached =
    previewCache.get(url) ?? (!url.includes('?') ? previewCache.get(`${url}?preview=1`) : undefined);

  let blob: Blob;
  if (cached) {
    cached.lastUsed = Date.now();
    blob = cached.blob;
  } else {
    const res = await apiFetch(url);
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.error) msg = err.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    blob = await res.blob();
  }

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fallbackFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export async function fetchAuthedBlobUrl(url: string): Promise<string> {
  return fetchCachedAuthedBlobUrl(url);
}
