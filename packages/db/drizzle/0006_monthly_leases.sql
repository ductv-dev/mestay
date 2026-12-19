CREATE TYPE "public"."rental_mode" AS ENUM('daily', 'monthly', 'flexible');--> statement-breakpoint
ALTER TYPE "public"."booking_kind" ADD VALUE 'monthly';--> statement-breakpoint
CREATE TABLE "lease_periods" (
	"booking_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"full_end" date NOT NULL,
	"people" smallint NOT NULL,
	"rent" numeric(14, 0) NOT NULL,
	"electricity_rate" numeric(14, 0) NOT NULL,
	"water_rate" numeric(14, 0) NOT NULL,
	"water_per_person" boolean NOT NULL,
	"service_fee" numeric(14, 0) NOT NULL,
	"discount" numeric(14, 0) NOT NULL,
	"start_meter" integer,
	"end_meter" integer,
	"total" numeric(14, 0),
	"paid_at" timestamp with time zone,
	CONSTRAINT "lease_periods_booking_id_start_date_pk" PRIMARY KEY("booking_id","start_date"),
	CONSTRAINT "lease_periods_dates_check" CHECK ("lease_periods"."start_date" < "lease_periods"."end_date" and "lease_periods"."end_date" <= "lease_periods"."full_end"),
	CONSTRAINT "lease_periods_prices_check" CHECK ("lease_periods"."people" > 0 and "lease_periods"."rent" >= 0 and "lease_periods"."electricity_rate" >= 0
    and "lease_periods"."water_rate" >= 0 and "lease_periods"."service_fee" >= 0 and "lease_periods"."discount" >= 0),
	CONSTRAINT "lease_periods_bill_check" CHECK ((
    "lease_periods"."total" is null and "lease_periods"."start_meter" is null and "lease_periods"."end_meter" is null and "lease_periods"."paid_at" is null
  ) or (
    "lease_periods"."total" is not null and "lease_periods"."total" >= 0 and "lease_periods"."start_meter" is not null and "lease_periods"."start_meter" >= 0
    and "lease_periods"."end_meter" is not null and "lease_periods"."end_meter" >= "lease_periods"."start_meter"
    and "lease_periods"."total" = "lease_periods"."rent" + ("lease_periods"."end_meter" - "lease_periods"."start_meter") * "lease_periods"."electricity_rate"
      + "lease_periods"."water_rate" * (case when "lease_periods"."water_per_person" then "lease_periods"."people" else 1 end)
      + "lease_periods"."service_fee" - "lease_periods"."discount"
  ))
);
--> statement-breakpoint
CREATE TABLE "leases" (
	"booking_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"whatsapp" text NOT NULL,
	"occupants" jsonb NOT NULL,
	"initial_meter" integer NOT NULL,
	"anchor_day" smallint NOT NULL,
	"rent" numeric(14, 0) NOT NULL,
	"electricity_rate" numeric(14, 0) NOT NULL,
	"water_rate" numeric(14, 0) NOT NULL,
	"water_per_person" boolean NOT NULL,
	"service_fee" numeric(14, 0) NOT NULL,
	"discount" numeric(14, 0) NOT NULL,
	CONSTRAINT "leases_meter_check" CHECK ("leases"."initial_meter" >= 0),
	CONSTRAINT "leases_anchor_check" CHECK ("leases"."anchor_day" between 1 and 31)
);
--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "rental_mode" "rental_mode" DEFAULT 'daily' NOT NULL;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_booking_id_leases_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."leases"("booking_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leases" ADD CONSTRAINT "leases_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lease_periods_due_idx" ON "lease_periods" USING btree ("tenant_id","property_id","end_date") WHERE "lease_periods"."paid_at" is null;--> statement-breakpoint
CREATE INDEX "leases_scope_idx" ON "leases" USING btree ("tenant_id","property_id");