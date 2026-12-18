import { useState } from 'react';

interface FormSchema {
  safeParse(input: unknown): { success: boolean; data?: unknown };
}

/** So sánh giá trị sau khi schema API chuẩn hóa khoảng trắng, email, quyền tòa… */
export function formSnapshot(schema: FormSchema, input: unknown) {
  const result = schema.safeParse(input);
  return JSON.stringify(result.success ? result.data : input);
}

/** Chụp giá trị một lần khi mở biểu mẫu, tránh lấy nhầm dữ liệu đồng bộ nền làm mốc. */
export function useFormChanged(schema: FormSchema, input: unknown) {
  const snapshot = formSnapshot(schema, input);
  const [initial] = useState(snapshot);
  return snapshot !== initial;
}
