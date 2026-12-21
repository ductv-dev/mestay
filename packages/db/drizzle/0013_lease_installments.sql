ALTER TABLE "lease_periods" ADD COLUMN "installments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_installments_check" CHECK (
    jsonb_typeof("lease_periods"."installments") = 'array' and
    ("lease_periods"."installments" = '[]'::jsonb or "lease_periods"."paid_at" is null or "lease_periods"."collection" is not null)
  );