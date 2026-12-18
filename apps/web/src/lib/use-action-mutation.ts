import { useMutation, type UseMutationOptions } from '@tanstack/react-query';
import { useRef } from 'react';

/** Chặn lần bấm lặp trước khi React kịp hiển thị isPending và khóa nút. */
export function useActionMutation<TData, TVariables = void>(
  options: UseMutationOptions<TData, Error, TVariables>,
) {
  const mutation = useMutation(options);
  const active = useRef<Promise<TData> | null>(null);

  const mutateAsync: typeof mutation.mutateAsync = (...args) => {
    active.current ??= mutation.mutateAsync(...args).finally(() => {
      active.current = null;
    });
    return active.current;
  };

  const mutate: typeof mutation.mutate = (...args) => {
    // Giống mutate của TanStack Query, lỗi được chuyển cho onError và mutation.error.
    void mutateAsync(...args).catch(() => {});
  };
  return { ...mutation, mutate, mutateAsync };
}
