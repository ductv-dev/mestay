ALTER TABLE "audit_logs" ADD COLUMN "impersonator_id" uuid;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "impersonator_id" uuid;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "support_reason" text;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_impersonator_id_users_id_fk" FOREIGN KEY ("impersonator_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_support_reason" CHECK ("auth_sessions"."impersonator_id" is null or "auth_sessions"."support_reason" is not null);