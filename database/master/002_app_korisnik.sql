-- =====================================================================
-- OKVIR – MySQL korisnik preko kojeg aplikacija čita master bazu
--
-- Pokrenuti kao root. PRIJE pokretanja zamijeniti JAKA_LOZINKA,
-- i istu lozinku upisati u .env (DB_PASSWORD). Ovaj fajl sa pravom
-- lozinkom NE commit-ovati.
--
-- 'localhost' = aplikacija i baza su na istom serveru.
-- Ako se aplikacija spaja sa druge mašine, umjesto 'localhost' upisati
-- IP adresu aplikacijskog servera (nikad '%').
-- =====================================================================

CREATE USER IF NOT EXISTS 'okvir_app'@'localhost' IDENTIFIED BY 'JAKA_LOZINKA';

-- Aplikacija samo čita i upisuje podatke – ne može brisati tabele ni mijenjati strukturu
GRANT SELECT, INSERT, UPDATE ON okvir_master.* TO 'okvir_app'@'localhost';

FLUSH PRIVILEGES;
