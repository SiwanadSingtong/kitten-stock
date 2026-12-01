import { useEffect, useState } from 'react';

export function useDebounce<T>(value: T, delayMs = 300): { debouncedValue: T; isDebouncing: boolean } {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return {
    debouncedValue,
    isDebouncing: debouncedValue !== value,
  };
}
