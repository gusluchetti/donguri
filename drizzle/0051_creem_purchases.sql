CREATE TABLE "creem_purchases" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"plan" text NOT NULL,
	"paid_until" timestamp,
	"ending" boolean DEFAULT false NOT NULL,
	"ended" boolean DEFAULT false NOT NULL,
	"event_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creem_purchases" ADD CONSTRAINT "creem_purchases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_creem_purchases_user" ON "creem_purchases" USING btree ("user_id");