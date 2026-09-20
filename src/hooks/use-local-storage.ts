"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";

/**
 * SSR-safe localStorage state built on useSyncExternalStore.
 * Server snapshot is always the default value so server and first client render match;
 * the third tuple element becomes true once the browser value is in use.
 */

const listeners = new Map<string, Set<() => void>>();

function emit(key: string) {
  listeners.get(key)?.forEach((cb) => cb());
}

function subscribeTo(key: string) {
  return (cb: () => void) => {
    let set = listeners.get(key);
    if (!set) {
      set = new Set();
      listeners.set(key, set);
    }
    set.add(cb);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) cb();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      set?.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  };
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocalStorage(key: string, value: unknown) {
  try {
    if (value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota / privacy errors */
  }
  emit(key);
}

export function useLocalStorage<T>(key: string, initialValue: T) {
  // Freeze the default on first render so callers may pass literals without destabilising the setter.
  const [initial] = useState(() => initialValue);
  const subscribe = useMemo(() => subscribeTo(key), [key]);
  const raw = useSyncExternalStore(subscribe, () => readRaw(key), () => null);
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const value = useMemo<T>(() => {
    if (raw === null) return initial;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return initial;
    }
  }, [raw, initial]);

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const current = (() => {
        const r = readRaw(key);
        if (r === null) return initial;
        try {
          return JSON.parse(r) as T;
        } catch {
          return initial;
        }
      })();
      const resolved = typeof next === "function" ? (next as (p: T) => T)(current) : next;
      writeLocalStorage(key, resolved);
    },
    [key, initial],
  );

  return [value, set, hydrated] as const;
}
