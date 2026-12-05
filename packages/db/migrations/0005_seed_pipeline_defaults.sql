-- Výchozí fáze pipeline (SPEC 6.3) – manažer je může přejmenovat, přidat nebo skrýt.
INSERT INTO "pipeline_stages" ("name", "sort_order", "kind") VALUES
  ('Lead', 10, 'open'),
  ('Kontaktován', 20, 'open'),
  ('Schůzka', 30, 'open'),
  ('Nabídka odeslána', 40, 'open'),
  ('Vyjednávání', 50, 'open'),
  ('Vyhráno', 90, 'won'),
  ('Prohráno', 100, 'lost');
--> statement-breakpoint
-- Výchozí důvody prohry (SPEC 6.3).
INSERT INTO "lost_reasons" ("name", "sort_order") VALUES
  ('Cena', 10),
  ('Zůstal u současného operátora', 20),
  ('Závazek u konkurence', 30),
  ('Nereaguje', 40),
  ('Jiné', 50);
--> statement-breakpoint
-- Výchozí pravidla disciplíny (SPEC 6.4.1): týdenní cíle 50/8/5, „Nejdřív dořeš“ od 5 úkolů po termínu.
INSERT INTO "app_settings" ("key", "value") VALUES
  ('discipline.defaultTargets', '{"calls": 50, "meetings": 8, "offers": 5}'),
  ('discipline.overdueBlockThreshold', '5')
ON CONFLICT ("key") DO NOTHING;
