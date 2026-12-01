ALTER TABLE "sites" ADD COLUMN "premises_type" text DEFAULT 'COMMERCIAL' NOT NULL;--> statement-breakpoint
UPDATE "sites" SET "premises_type" = 'RESIDENTIAL' WHERE "system_category" ~* '\m(LD[123]|PD[12])\M|grade\s*[cdf]';
