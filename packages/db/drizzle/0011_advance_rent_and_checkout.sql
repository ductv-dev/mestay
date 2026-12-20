ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_collection_check";--> statement-breakpoint
ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_bill_check";--> statement-breakpoint
ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_booking_id_start_date_pk";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "opening" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_booking_id_start_date_opening_pk" PRIMARY KEY("booking_id","start_date","opening");--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "rent_start" date;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "rent_end" date;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "rent_full_end" date;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "checkout_fees" jsonb;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "deposit_charge" numeric(14, 0) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "deposit_used" numeric(14, 0) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "checkout_extras" jsonb;--> statement-breakpoint
ALTER TABLE "leases" ADD COLUMN "advance_from" date;--> statement-breakpoint
ALTER TABLE "leases" ADD COLUMN "external_deposit" numeric(14, 0) DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Giữ nguyên tiền và thời gian thuê của hóa đơn theo cách thu cũ.
UPDATE "lease_periods" SET "rent_start" = "start_date", "rent_end" = "end_date", "rent_full_end" = "full_end";
--> statement-breakpoint
CREATE UNIQUE INDEX "lease_periods_rent_unique" ON "lease_periods" USING btree ("booking_id","rent_start");--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_deposit_check" CHECK (
    "lease_periods"."deposit_charge" >= 0 and "lease_periods"."deposit_used" >= 0
    and ("lease_periods"."opening" or "lease_periods"."deposit_charge" = 0)
    and ("lease_periods"."rent_start" is null or "lease_periods"."deposit_used" = 0)
    and ("lease_periods"."total" is not null or "lease_periods"."deposit_used" = 0)
  );--> statement-breakpoint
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
      and "lease_periods"."start_meter" is not distinct from "lease_periods"."end_meter"))
  );--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_collection_check" CHECK (
    "lease_periods"."credit" >= 0 and ("lease_periods"."collection" is null or (
      "lease_periods"."paid_at" is not null and "lease_periods"."confirmed_at" is not null
      and "lease_periods"."collection" ?& array['lines', 'received', 'returned', 'retained', 'forwarded']
      and jsonb_typeof("lease_periods"."collection"->'lines') = 'array'
      and ("lease_periods"."collection"->>'returned')::numeric >= 0
      and ("lease_periods"."collection"->>'forwarded')::numeric >= 0
      and ("lease_periods"."collection"->>'retained')::numeric between 0 and 10000
      and ("lease_periods"."collection"->>'received')::numeric + "lease_periods"."credit" + "lease_periods"."deposit_used"
        = "lease_periods"."total" + ("lease_periods"."collection"->>'forwarded')::numeric + ("lease_periods"."collection"->>'retained')::numeric
    ))
  );--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_bill_check" CHECK ((
    "lease_periods"."total" is null and "lease_periods"."start_meter" is null and "lease_periods"."end_meter" is null and "lease_periods"."paid_at" is null
  ) or (
    "lease_periods"."total" is not null and "lease_periods"."total" >= 0 and "lease_periods"."start_meter" is not null and "lease_periods"."start_meter" >= 0
    and "lease_periods"."end_meter" is not null and "lease_periods"."end_meter" >= "lease_periods"."start_meter"
    and "lease_periods"."total" = "lease_periods"."rent" + ("lease_periods"."end_meter" - "lease_periods"."start_meter") * "lease_periods"."electricity_rate"
      + "lease_periods"."water_rate" * (case when "lease_periods"."water_per_person" then "lease_periods"."people" else 1 end)
      + "lease_periods"."service_fee" - "lease_periods"."discount"
      + "lease_periods"."deposit_charge" + coalesce(("lease_periods"."checkout_extras"->>'damage')::numeric, 0)
      + coalesce(("lease_periods"."checkout_extras"->>'cleaning')::numeric, 0)
  ));--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_deposit_check" CHECK ("leases"."external_deposit" >= 0);
