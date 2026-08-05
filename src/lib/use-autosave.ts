"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Debounced autosave with an escape hatch.
 *
 * `flush` matters as much as the debounce: any action that makes the server
 * re-read what we're editing (accepting a proposal, for one) has to push the
 * pending edit first, or the server will merge into a stale copy and the last
 * few keystrokes vanish.
 */
export function useAutosave<T>(save: (value: T) => Promise<unknown>, delay = 800) {
  const [status, setStatus] = useState<SaveStatus>("idle");

  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Kept in a ref so a re-created `save` never leaves a stale closure behind.
  // Assigned in an effect, not during render, so a discarded render can't
  // overwrite the callback the committed one is using.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const next = pending.current;
    if (!next) return;
    pending.current = null;

    setStatus("saving");
    try {
      await saveRef.current(next.value);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }, []);

  const schedule = useCallback(
    (value: T) => {
      pending.current = { value };
      setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), delay);
    },
    [flush, delay],
  );

  // Navigating away mid-debounce shouldn't drop the last edit.
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current) void saveRef.current(pending.current.value);
    };
  }, []);

  return { schedule, flush, status };
}
