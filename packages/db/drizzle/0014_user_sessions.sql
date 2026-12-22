ALTER TABLE "auth_sessions" RENAME COLUMN "refresh_token_hash" TO "token_hash";--> statement-breakpoint
ALTER TABLE "auth_sessions" RENAME CONSTRAINT "auth_sessions_refresh_token_hash_unique" TO "auth_sessions_token_hash_unique";--> statement-breakpoint
ALTER TABLE "login_attempts" ADD COLUMN "user_agent" text;--> statement-breakpoint
CREATE INDEX "login_attempts_user_idx" ON "login_attempts" USING btree ("user_id","id");
