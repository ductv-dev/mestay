import { todayIso } from '@mestay/shared';
import { focusManager } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

export const SYNC_INTERVAL = 20_000;

export function useTodayIso() {
  const [today, setToday] = useState(todayIso);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setToday(todayIso());
    };
    const timer = setInterval(refresh, SYNC_INTERVAL);
    const unsubscribe = focusManager.subscribe(refresh);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  return today;
}
