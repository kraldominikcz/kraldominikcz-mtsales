-- Vyhledávání bez ohledu na diakritiku a velikost písmen (firmy, kontakty).
-- unaccent i pg_trgm jsou „trusted“ rozšíření – stačí vlastník databáze.
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
