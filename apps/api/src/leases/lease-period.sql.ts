import { leasePeriods, sql } from '@mestay/db';

// Chuỗi timestamptz PostgreSQL như "0026-11-08 06:00:00+00" có thể thành Invalid Date
// hoặc bị hiểu sai năm trong JS. Đọc mili giây để giữ đúng cả các khoản cũ đã nhập sai năm.
export const periodPaidAt = sql`extract(epoch from ${leasePeriods.paidAt}) * 1000`
  .mapWith((ms: string | null) => ms === null ? null : new Date(Number(ms)));

// Hóa đơn nhận phòng đến hạn đầu kỳ, các hóa đơn khác đến hạn vào đêm cuối.
export const periodDueDate = sql`case when ${leasePeriods.opening} then ${leasePeriods.start} else ${leasePeriods.end} - 1 end`;
export const installmentsSum = sql`coalesce((select sum((receipt->>'received')::numeric)
  from jsonb_array_elements(${leasePeriods.installments}) receipt), 0)`;

// Không báo nợ khi đã thu đủ, còn dư hoặc cần hoàn cọc.
export const unsettledPeriod = sql`${leasePeriods.paidAt} is null and (
  ${leasePeriods.total} is null or ${leasePeriods.total} > ${leasePeriods.credit} + ${leasePeriods.depositUsed} + ${installmentsSum}
)`;
