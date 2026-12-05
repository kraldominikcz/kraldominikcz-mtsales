CREATE TYPE "public"."operator" AS ENUM('vodafone', 'o2', 't_mobile', 'other');--> statement-breakpoint
CREATE TYPE "public"."service_type" AS ENUM('mobile', 'data', 'internet', 'tv', 'other');--> statement-breakpoint
CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ico" text,
	"dic" text,
	"name" text NOT NULL,
	"legal_form_code" text,
	"legal_form" text,
	"address_text" text,
	"street" text,
	"city" text,
	"postal_code" text,
	"region" text,
	"district" text,
	"address_point_code" bigint,
	"nace_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"primary_nace" text,
	"employee_category_code" text,
	"founded_on" date,
	"dissolved_on" date,
	"in_insolvency" boolean DEFAULT false NOT NULL,
	"website" text,
	"phone" text,
	"email" text,
	"internal_note" text,
	"owner_id" uuid NOT NULL,
	"ares_synced_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_persons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"role" text NOT NULL,
	"since" date,
	"person_key" text NOT NULL,
	"source" text DEFAULT 'ares' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_shareholders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"shareholder_ico" text,
	"shareholder_name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"first_name" text,
	"last_name" text NOT NULL,
	"position" text,
	"email" text,
	"phone" text,
	"note" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"type" "service_type" NOT NULL,
	"phone_number" text,
	"iccid" text,
	"tariff" text,
	"user_label" text,
	"monthly_price" bigint,
	"operator" "operator" NOT NULL,
	"operator_other" text,
	"commitment_end" date,
	"note" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_persons" ADD CONSTRAINT "company_persons_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_shareholders" ADD CONSTRAINT "company_shareholders_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "companies_ico_unique" ON "companies" USING btree ("ico") WHERE "companies"."ico" is not null;--> statement-breakpoint
CREATE INDEX "companies_owner_idx" ON "companies" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "companies_address_point_idx" ON "companies" USING btree ("address_point_code");--> statement-breakpoint
CREATE INDEX "company_persons_company_idx" ON "company_persons" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "company_persons_key_idx" ON "company_persons" USING btree ("person_key");--> statement-breakpoint
CREATE INDEX "company_shareholders_company_idx" ON "company_shareholders" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "company_shareholders_ico_idx" ON "company_shareholders" USING btree ("shareholder_ico");--> statement-breakpoint
CREATE INDEX "contacts_company_idx" ON "contacts" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "contacts_email_idx" ON "contacts" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "services_company_idx" ON "services" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "services_commitment_idx" ON "services" USING btree ("commitment_end");--> statement-breakpoint
CREATE INDEX "services_phone_idx" ON "services" USING btree ("phone_number");