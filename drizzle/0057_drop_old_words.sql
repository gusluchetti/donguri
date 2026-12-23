-- What 0056 replaced. The version that read these stopped serving when 0056's release took over.
ALTER TABLE "works" DROP COLUMN "subkind", DROP COLUMN "is_anime";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "tags";--> statement-breakpoint
ALTER TABLE "work_popularity" DROP COLUMN "is_anime";--> statement-breakpoint
ALTER TABLE "work_search" DROP COLUMN "is_anime";--> statement-breakpoint
ALTER TABLE "work_search_words" DROP COLUMN "is_anime";
