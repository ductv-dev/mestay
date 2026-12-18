ALTER TABLE "bookings" DROP CONSTRAINT "bookings_room_id_rooms_id_fk";
--> statement-breakpoint
DROP INDEX "rooms_property_name_unique";--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rooms_live_property_name_unique" ON "rooms" USING btree ("property_id","name") WHERE "rooms"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_deleted_inactive" CHECK ("rooms"."deleted_at" is null or not "rooms"."is_active");