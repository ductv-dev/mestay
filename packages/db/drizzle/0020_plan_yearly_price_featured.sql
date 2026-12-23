ALTER TABLE "plans" ADD COLUMN "price_yearly_monthly" numeric(14, 0);--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "is_featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "plans_featured_unique" ON "plans" USING btree ("is_featured") WHERE "plans"."is_featured";--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_yearly_price_check" CHECK ("plans"."price_yearly_monthly" is null or "plans"."price_yearly_monthly" between 0 and "plans"."price_monthly");