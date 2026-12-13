-- Every new or changed row is checked from here on. Rows loaded before end and season dates had
-- a precision cannot comply until the catalog is loaded again, so the checks start unvalidated
-- and are validated below wherever the rows already comply.
ALTER TABLE "seasons" ADD CONSTRAINT "seasons_start_date_precision" CHECK ((start_date is null and start_precision is null) or (start_date is not null and start_precision is not null and start_precision in ('year', 'month', 'day') and (start_precision <> 'year' or extract(month from start_date) = 1) and (start_precision = 'day' or extract(day from start_date) = 1))) NOT VALID;--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_release_date_precision" CHECK ((release_date is null and release_precision is null) or (release_date is not null and release_precision is not null and release_precision in ('year', 'month', 'day') and (release_precision <> 'year' or extract(month from release_date) = 1) and (release_precision = 'day' or extract(day from release_date) = 1))) NOT VALID;--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_end_date_precision" CHECK ((end_date is null and end_precision is null) or (end_date is not null and end_precision is not null and end_precision in ('year', 'month', 'day') and (end_precision <> 'year' or extract(month from end_date) = 1) and (end_precision = 'day' or extract(day from end_date) = 1))) NOT VALID;--> statement-breakpoint
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('seasons', 'seasons_start_date_precision'),
    ('works', 'works_release_date_precision'),
    ('works', 'works_end_date_precision')) AS v(tbl, con)
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', c.tbl, c.con);
    EXCEPTION WHEN check_violation THEN
      RAISE NOTICE '% left unvalidated: some rows predate stored precision', c.con;
    END;
  END LOOP;
END $$;
