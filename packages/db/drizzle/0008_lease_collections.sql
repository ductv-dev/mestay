CREATE TABLE "lease_payment_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_invoice_check";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "credit" numeric(14, 0) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD COLUMN "collection" jsonb;--> statement-breakpoint
ALTER TABLE "lease_payment_options" ADD CONSTRAINT "lease_payment_options_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease_payment_options" ADD CONSTRAINT "lease_payment_options_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lease_payment_options_label_idx" ON "lease_payment_options" USING btree ("tenant_id","property_id",lower("config"->>'label')) WHERE "lease_payment_options"."is_active";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_collection_check" CHECK (
    "lease_periods"."credit" >= 0 and ("lease_periods"."collection" is null or (
      "lease_periods"."paid_at" is not null and "lease_periods"."confirmed_at" is not null
      and "lease_periods"."collection" ?& array['lines', 'received', 'returned', 'retained', 'forwarded']
      and jsonb_typeof("lease_periods"."collection"->'lines') = 'array'
      and ("lease_periods"."collection"->>'returned')::numeric >= 0
      and ("lease_periods"."collection"->>'forwarded')::numeric >= 0
      and ("lease_periods"."collection"->>'retained')::numeric between 0 and 10000
      and ("lease_periods"."collection"->>'received')::numeric + "lease_periods"."credit"
        = "lease_periods"."total" + ("lease_periods"."collection"->>'forwarded')::numeric + ("lease_periods"."collection"->>'retained')::numeric
    ))
  );--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_invoice_check" CHECK (
    ("lease_periods"."invoice" is null or "lease_periods"."total" is not null)
    and ("lease_periods"."sent_at" is null) = ("lease_periods"."invoice_language" is null)
    and ("lease_periods"."sent_at" is null or "lease_periods"."invoice" is not null)
    and ("lease_periods"."confirmed_at" is null or "lease_periods"."sent_at" is not null)
    and ("lease_periods"."paid_at" is null or "lease_periods"."invoice" is null or
      ("lease_periods"."confirmed_at" is not null and ("lease_periods"."payment_method" is not null or "lease_periods"."collection" is not null)
        and "lease_periods"."collected_by" is not null))
    and ("lease_periods"."paid_at" is not null or
      ("lease_periods"."payment_method" is null and "lease_periods"."payment_reference" is null and "lease_periods"."collected_by" is null))
  );