import { useCallback, useEffect, useRef } from "react";

/**
 * Local draft persistence: keeps unsent form input in localStorage so a reload,
 * crash or accidental tab close doesn't lose it. Drafts live only in this browser
 * and expire after a week. Nothing here talks to the server or bypasses any rule;
 * a draft is just text until the person submits it.
 */
const PREFIX = "trackerr-draft:";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface Stored<T> {
  savedAt: number;
  value: T;
}

export function readDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Stored<T>;
    if (!parsed || typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, value: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), value } satisfies Stored<T>));
  } catch {
    // storage can be full or blocked; drafts are best-effort
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {}
}

/**
 * Saves `value` shortly after it stops changing (and immediately on page hide or unmount).
 * When `keep` is false the stored draft is removed instead.
 * Pass `key = null` to pause autosaving, e.g. while a form is closed or still loading its draft.
 * Returns `discard()`: call it after a successful submit (or "start over") so the draft
 * isn't written back by the pending flush.
 */
export function useDraft<T>(key: string | null, value: T, keep: boolean, delay = 400) {
  const json = JSON.stringify(value);
  const latest = useRef({ key, json });
  latest.current = { key, json };
  const skip = useRef<{ key: string; json: string } | null>(null);

  useEffect(() => {
    if (!key) {
      skip.current = null;
      return;
    }
    let pending = true;
    const flush = () => {
      if (!pending) return;
      pending = false;
      if (skip.current && skip.current.key === key && skip.current.json === json) return;
      if (keep) writeDraft(key, JSON.parse(json) as T);
      else clearDraft(key);
    };
    const id = window.setTimeout(flush, delay);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [key, json, keep, delay]);

  return useCallback(() => {
    const { key: k, json: j } = latest.current;
    if (!k) return;
    skip.current = { key: k, json: j };
    clearDraft(k);
  }, []);
}