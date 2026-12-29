import { useState, useEffect, useCallback, useRef } from "react";

// Shared per-widget runtime state store keyed by `${widgetId}::${key}`.
// Keeps normal canvas cards and maximized focus modal instances 100% in sync.
const sharedStore = new Map();
const sharedListeners = new Map();

export function getSharedWidgetValue(widgetId, key, fallback) {
  if (!widgetId) return typeof fallback === "function" ? fallback() : fallback;
  const storeKey = `${widgetId}::${key}`;
  if (sharedStore.has(storeKey)) return sharedStore.get(storeKey);
  return typeof fallback === "function" ? fallback() : fallback;
}

export function setSharedWidgetValue(widgetId, key, valueOrUpdater, sender = null) {
  if (!widgetId) return valueOrUpdater;
  const storeKey = `${widgetId}::${key}`;
  const prev = sharedStore.get(storeKey);
  const next = typeof valueOrUpdater === "function" ? valueOrUpdater(prev) : valueOrUpdater;
  sharedStore.set(storeKey, next);
  const subs = sharedListeners.get(storeKey);
  if (subs) {
    subs.forEach((fn) => {
      if (fn !== sender) fn(next);
    });
  }
  return next;
}

/**
 * Drop-in replacement for useState that synchronizes state across all mounted
 * instances sharing the same (widgetId, key) pair (e.g. canvas card + maximized modal).
 * Falls back to normal local useState when widgetId is omitted.
 */
export function useSharedWidgetState(widgetId, key, initialValue) {
  const storeKey = widgetId ? `${widgetId}::${key}` : null;
  const listenerRef = useRef(null);

  const [value, setLocalValue] = useState(() => {
    if (storeKey && sharedStore.has(storeKey)) {
      return sharedStore.get(storeKey);
    }
    return typeof initialValue === "function" ? initialValue() : initialValue;
  });

  useEffect(() => {
    if (!storeKey) return;
    // If the key already exists (e.g. another instance mounted earlier), sync to it
    if (sharedStore.has(storeKey)) {
      setLocalValue(sharedStore.get(storeKey));
    }
    const listener = (next) => {
      setLocalValue(next);
    };
    listenerRef.current = listener;
    if (!sharedListeners.has(storeKey)) {
      sharedListeners.set(storeKey, new Set());
    }
    sharedListeners.get(storeKey).add(listener);
    return () => {
      listenerRef.current = null;
      const set = sharedListeners.get(storeKey);
      if (set) {
        set.delete(listener);
        if (set.size === 0) sharedListeners.delete(storeKey);
      }
    };
  }, [storeKey]);

  const setValue = useCallback(
    (valueOrUpdater) => {
      setLocalValue((prev) => {
        const next = typeof valueOrUpdater === "function" ? valueOrUpdater(prev) : valueOrUpdater;
        if (storeKey) {
          sharedStore.set(storeKey, next);
          const subs = sharedListeners.get(storeKey);
          if (subs) {
            subs.forEach((fn) => {
              if (fn !== listenerRef.current) fn(next);
            });
          }
        }
        return next;
      });
    },
    [storeKey]
  );

  return [value, setValue];
}
