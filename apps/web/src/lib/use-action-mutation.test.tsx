import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { useActionMutation } from './use-action-mutation';

it('chỉ gửi một lần trước khi giao diện cập nhật và cho thử lại sau lỗi', async () => {
  const client = new QueryClient();
  const request = vi.fn(async () => 'ok').mockRejectedValueOnce(new Error('Lỗi thử nghiệm'));
  let submit!: () => Promise<string>;
  let click!: () => void;

  // Giữ nguyên lần render đầu để mô phỏng hai lần bấm trước khi nút kịp khóa.
  function Form() {
    const action = useActionMutation({ mutationFn: request });
    submit = action.mutateAsync;
    click = action.mutate;
    return null;
  }

  renderToStaticMarkup(<QueryClientProvider client={client}><Form /></QueryClientProvider>);
  click();
  click();
  await expect(submit()).rejects.toThrow('Lỗi thử nghiệm');
  expect(request).toHaveBeenCalledTimes(1);
  await expect(Promise.all([submit(), submit()])).resolves.toEqual(['ok', 'ok']);
  expect(request).toHaveBeenCalledTimes(2);
  await submit();
  expect(request).toHaveBeenCalledTimes(3);
  client.clear();
});
