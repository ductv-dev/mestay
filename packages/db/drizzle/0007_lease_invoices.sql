CREATE TYPE "public"."invoice_language" AS ENUM('vi', 'ru', 'en', 'zh', 'ko');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'transfer', 'card', 'wallet', 'other');--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "invoice" jsonb;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "invoice_language" "invoice_language";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "payment_method" "payment_method";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "payment_reference" text;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "collected_by" text;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_invoice_check" CHECK (
    ("lease_periods"."invoice" is null or "lease_periods"."total" is not null)
    and ("lease_periods"."sent_at" is null) = ("lease_periods"."invoice_language" is null)
    and ("lease_periods"."sent_at" is null or "lease_periods"."invoice" is not null)
    and ("lease_periods"."confirmed_at" is null or "lease_periods"."sent_at" is not null)
    and ("lease_periods"."paid_at" is null or "lease_periods"."invoice" is null or
      ("lease_periods"."confirmed_at" is not null and "lease_periods"."payment_method" is not null and "lease_periods"."collected_by" is not null))
    and ("lease_periods"."paid_at" is not null or
      ("lease_periods"."payment_method" is null and "lease_periods"."payment_reference" is null and "lease_periods"."collected_by" is null))
  );