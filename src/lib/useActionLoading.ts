'use client';

import { useCallback, useRef, useState } from 'react';

const MIN_FEEDBACK_MS = 180;

export function useActionLoading() {
  const [loading, setLoading] = useState(false);
  const busyRef = useRef(false);

  const run = useCallback(async <T,>(action: () => T | Promise<T>): Promise<T | undefined> => {
    if (busyRef.current) return undefined;
    busyRef.current = true;
    setLoading(true);
    const start = Date.now();
    try {
      const result = await action();
      const elapsed = Date.now() - start;
      if (elapsed < MIN_FEEDBACK_MS) {
        await new Promise((resolve) => window.setTimeout(resolve, MIN_FEEDBACK_MS - elapsed));
      }
      return result;
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, []);

  return { loading, run };
}
