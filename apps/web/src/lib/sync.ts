import { todayIso } from '@mestay/shared';
import { focusManager } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

export const SESSION_INTERVAL = 20_000;
export const BOOKING_INTERVAL = 30_000;

// Luôn kiểm tra lại dữ liệu vận hành khi quay về ứng dụng, kể cả khi cache còn mới.
export const resumeSync = {
  refetchOnWindowFocus: 'always',
  refetchOnReconnect: 'always',
} as const;

export function useTodayIso() {
  const [today, setToday] = useState(todayIso);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setToday(todayIso());
    };
    const timer = setInterval(refresh, SESSION_INTERVAL);
    const unsubscribe = focusManager.subscribe(refresh);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  return today;
}
