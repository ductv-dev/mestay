CREATE TYPE "public"."subscription_kind" AS ENUM('trial', 'renewal', 'adjustment');--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price_monthly" numeric(14, 0) DEFAULT 0 NOT NULL,
	"max_properties" integer,
	"max_rooms" integer,
	"max_users" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_price_check" CHECK ("plans"."price_monthly" >= 0),
	CONSTRAINT "plans_limits_check" CHECK (coalesce("plans"."max_properties", 1) > 0 and coalesce("plans"."max_rooms", 1) > 0 and coalesce("plans"."max_users", 1) > 0)
);
--> statement-breakpoint
CREATE TABLE "tenant_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"kind" "subscription_kind" NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"months" smallint,
	"amount" numeric(14, 0) DEFAULT 0 NOT NULL,
	"method" "payment_method",
	"paid_on" date,
	"note" text,
	"created_by_id" uuid,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by_name" text,
	"void_reason" text,
	CONSTRAINT "tenant_subscriptions_amount_check" CHECK ("tenant_subscriptions"."amount" >= 0),
	CONSTRAINT "tenant_subscriptions_renewal_check" CHECK ("tenant_subscriptions"."kind" <> 'renewal' or ("tenant_subscriptions"."months" > 0 and "tenant_subscriptions"."paid_on" is not null and "tenant_subscriptions"."method" is not null and "tenant_subscriptions"."starts_on" is not null and "tenant_subscriptions"."ends_on" is not null)),
	CONSTRAINT "tenant_subscriptions_void_check" CHECK (("tenant_subscriptions"."voided_at" is null) = ("tenant_subscriptions"."void_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "suspended_reason" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "expires_on" date;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "is_trial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plans_name_unique" ON "plans" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "tenant_subscriptions_tenant_idx" ON "tenant_subscriptions" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "tenant_subscriptions_paid_idx" ON "tenant_subscriptions" USING btree ("paid_on") WHERE "tenant_subscriptions"."kind" = 'renewal' and "tenant_subscriptions"."voided_at" is null;--> statement-breakpoint
-- Viết tay: ba gói ban đầu (quản trị hệ thống sửa được). Khách hàng hiện có chuyển sang gói Pro, không hết hạn.
INSERT INTO "plans" ("name", "description", "price_monthly", "max_properties", "max_rooms", "max_users") VALUES
	('Basic', 'Một tòa nhỏ', 299000, 1, 10, 3),
	('Plus', 'Vài tòa, có quản lý và lễ tân', 699000, 3, 40, 10),
	('Pro', 'Nhiều tòa, không giới hạn tài khoản', 1490000, NULL, 120, NULL);--> statement-breakpoint
UPDATE "tenants" SET "plan_id" = (SELECT "id" FROM "plans" WHERE "name" = 'Pro');--> statement-breakpoint
INSERT INTO "tenant_subscriptions" ("tenant_id", "plan_id", "kind", "note", "created_by_name")
	SELECT "id", "plan_id", 'adjustment', 'Chuyển sang gói Pro khi ra mắt gói dịch vụ', 'Hệ thống' FROM "tenants";--> statement-breakpoint
ALTER TABLE "tenants" ALTER COLUMN "plan_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenants_plan_idx" ON "tenants" USING btree ("plan_id");--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_trial_expiry" CHECK (not "tenants"."is_trial" or "tenants"."expires_on" is not null);