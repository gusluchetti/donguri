CREATE TABLE "work_search_words" (
	"work_id" text NOT NULL,
	"word" text NOT NULL,
	"kind" text NOT NULL,
	"is_anime" boolean DEFAULT false NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "work_search_words_work_id_word_pk" PRIMARY KEY("work_id","word")
);
--> statement-breakpoint
-- Filled from the search rows already there: every word of a title after its first.
INSERT INTO "work_search_words" ("work_id", "word", "kind", "is_anime", "rank")
SELECT DISTINCT ON (s.work_id, t.word) s.work_id, t.word, s.kind, s.is_anime, s.rank
FROM work_search s, unnest(string_to_array(s.term, ' ')) WITH ORDINALITY AS t(word, place)
WHERE NOT s.shorthand AND t.place > 1 AND char_length(t.word) >= 3
ORDER BY s.work_id, t.word
ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "work_search_words" ADD CONSTRAINT "work_search_words_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_work_search_words_word" ON "work_search_words" USING btree ("word","rank" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_search_words_kind" ON "work_search_words" USING btree ("word","kind","rank" DESC NULLS LAST);