-- Khoản phí khác của hợp đồng thuê tháng lưu dạng jsonb [{ name, amount, per, quantity }].
-- CHECK không chạy được truy vấn con nên tính tổng và kiểm tra hợp lệ qua hai hàm IMMUTABLE.
-- per: room = cố định mỗi phòng, person = nhân số người của kỳ, unit = nhân số lượng.
CREATE OR REPLACE FUNCTION lease_fees_valid(fees jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN jsonb_typeof(fees) IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(fees) > 10 THEN false
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(fees) AS fee
      WHERE CASE
        WHEN jsonb_typeof(fee) <> 'object'
          OR jsonb_typeof(fee->'name') IS DISTINCT FROM 'string'
          OR jsonb_typeof(fee->'amount') IS DISTINCT FROM 'number'
          OR jsonb_typeof(fee->'quantity') IS DISTINCT FROM 'number'
          OR coalesce(fee->>'per', '') NOT IN ('room', 'person', 'unit') THEN true
        ELSE length(btrim(fee->>'name')) NOT BETWEEN 1 AND 60
          OR (fee->>'amount')::numeric < 0 OR (fee->>'amount')::numeric > 999999999999
          OR (fee->>'amount')::numeric <> trunc((fee->>'amount')::numeric)
          OR (fee->>'quantity')::numeric NOT BETWEEN 1 AND 99
          OR (fee->>'quantity')::numeric <> trunc((fee->>'quantity')::numeric)
          OR (fee->>'per' <> 'unit' AND (fee->>'quantity')::numeric <> 1)
      END
    )
  END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION lease_fees_total(fees jsonb, people integer) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce(sum((fee->>'amount')::numeric * CASE fee->>'per'
    WHEN 'person' THEN people
    WHEN 'unit' THEN (fee->>'quantity')::numeric
    ELSE 1 END), 0)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(fees) = 'array' THEN fees ELSE '[]'::jsonb END) AS fee
$$;
--> statement-breakpoint
-- Viết tay: CHECK không được dùng truy vấn con, nên tổng và kiểm tra khoản phí khác (jsonb) nằm trong hàm IMMUTABLE.
-- Công thức phải khớp leaseFeeAmount trong @mestay/shared: room × 1, person × số người, unit × quantity.
CREATE OR REPLACE FUNCTION lease_fees_total(fees jsonb, people integer) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce(sum((fee->>'amount')::numeric * CASE fee->>'per'
    WHEN 'person' THEN people WHEN 'unit' THEN (fee->>'quantity')::numeric ELSE 1 END), 0)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(fees) = 'array' THEN fees ELSE '[]'::jsonb END) AS fee
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION lease_fees_valid(fees jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN jsonb_typeof(fees) IS DISTINCT FROM 'array' OR jsonb_array_length(fees) > 10 THEN false
  ELSE NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(fees) AS fee
    WHERE CASE
      WHEN jsonb_typeof(fee) <> 'object'
        OR jsonb_typeof(fee->'name') IS DISTINCT FROM 'string'
        OR jsonb_typeof(fee->'amount') IS DISTINCT FROM 'number'
        OR jsonb_typeof(fee->'quantity') IS DISTINCT FROM 'number'
        OR coalesce(fee->>'per', '') NOT IN ('room', 'person', 'unit') THEN true
      ELSE length(btrim(fee->>'name')) NOT BETWEEN 1 AND 60
        OR (fee->>'amount')::numeric NOT BETWEEN 0 AND 999999999999
        OR (fee->>'amount')::numeric <> trunc((fee->>'amount')::numeric)
        OR (fee->>'quantity')::numeric NOT BETWEEN 1 AND 99
        OR (fee->>'quantity')::numeric <> trunc((fee->>'quantity')::numeric)
        OR (fee->>'per' <> 'unit' AND (fee->>'quantity')::numeric <> 1)
    END
  ) END
$$;--> statement-breakpoint
ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_rent_dates_check";--> statement-breakpoint
ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_prices_check";--> statement-breakpoint
ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_bill_check";--> statement-breakpoint
ALTER TABLE "leases" DROP CONSTRAINT "leases_meter_check";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "water_metered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "other_fees" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "start_water" integer;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "end_water" integer;--> statement-breakpoint
ALTER TABLE "leases" ADD COLUMN "initial_water" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "leases" ADD COLUMN "water_metered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leases" ADD COLUMN "other_fees" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "lease_defaults" jsonb;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_rent_dates_check" CHECK (
    (case when "lease_periods"."rent_start" is null then
      not "lease_periods"."opening" and "lease_periods"."rent_end" is null and "lease_periods"."rent_full_end" is null
      and "lease_periods"."rent" = 0 and "lease_periods"."discount" = 0
    else
      "lease_periods"."rent_end" is not null and "lease_periods"."rent_full_end" is not null
      and "lease_periods"."rent_start" < "lease_periods"."rent_end" and "lease_periods"."rent_end" <= "lease_periods"."rent_full_end"
      and ("lease_periods"."rent_start" = "lease_periods"."start_date" or "lease_periods"."rent_start" = "lease_periods"."end_date")
    end)
    and (not "lease_periods"."opening" or ("lease_periods"."rent_start" = "lease_periods"."start_date"
      and "lease_periods"."water_rate" = 0 and "lease_periods"."service_fee" = 0 and "lease_periods"."electricity_rate" = 0
      and lease_fees_total("lease_periods"."other_fees", "lease_periods"."people") = 0
      and "lease_periods"."start_meter" is not distinct from "lease_periods"."end_meter"))
  );--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_prices_check" CHECK ("lease_periods"."people" > 0 and "lease_periods"."rent" >= 0 and "lease_periods"."electricity_rate" >= 0
    and "lease_periods"."water_rate" >= 0 and "lease_periods"."service_fee" >= 0 and "lease_periods"."discount" >= 0 and not ("lease_periods"."water_metered" and "lease_periods"."water_per_person") and lease_fees_valid("lease_periods"."other_fees"));--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_bill_check" CHECK ((
    "lease_periods"."total" is null and "lease_periods"."start_meter" is null and "lease_periods"."end_meter" is null and "lease_periods"."paid_at" is null
    and "lease_periods"."start_water" is null and "lease_periods"."end_water" is null
  ) or (
    "lease_periods"."total" is not null and "lease_periods"."total" >= 0 and "lease_periods"."start_meter" is not null and "lease_periods"."start_meter" >= 0
    and "lease_periods"."end_meter" is not null and "lease_periods"."end_meter" >= "lease_periods"."start_meter"
    and (case when "lease_periods"."water_metered" and not "lease_periods"."opening"
      then "lease_periods"."start_water" is not null and "lease_periods"."start_water" >= 0
        and "lease_periods"."end_water" is not null and "lease_periods"."end_water" >= "lease_periods"."start_water"
      else "lease_periods"."start_water" is null and "lease_periods"."end_water" is null end)
    and "lease_periods"."total" = "lease_periods"."rent" + ("lease_periods"."end_meter" - "lease_periods"."start_meter") * "lease_periods"."electricity_rate"
      + (case when "lease_periods"."water_metered" and not "lease_periods"."opening"
        then ("lease_periods"."end_water" - "lease_periods"."start_water") * "lease_periods"."water_rate"
        else "lease_periods"."water_rate" * (case when "lease_periods"."water_per_person" then "lease_periods"."people" else 1 end) end)
      + "lease_periods"."service_fee" + lease_fees_total("lease_periods"."other_fees", "lease_periods"."people") - "lease_periods"."discount"
      + "lease_periods"."deposit_charge" + coalesce(("lease_periods"."checkout_extras"->>'damage')::numeric, 0)
      + coalesce(("lease_periods"."checkout_extras"->>'cleaning')::numeric, 0)
  ));--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_prices_check" CHECK (not ("leases"."water_metered" and "leases"."water_per_person") and lease_fees_valid("leases"."other_fees"));--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_meter_check" CHECK ("leases"."initial_meter" >= 0 and "leases"."initial_water" >= 0);