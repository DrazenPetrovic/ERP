-- =====================================================================
-- OKVIR – master migracija 006: da li klijent ima modul Servis
-- (servis mobilnih telefona i sl.). Po ovome se u meniju prikazuje
-- grupa "Servis", a server odbija servisne rute klijentu koji ga nema.
-- Pokrenuti kao root.
--
-- VAŽNO: prijava čita kolonu ima_servis – pokrenuti PRIJE nove verzije
-- backend-a, inače prijava ne radi.
--
-- Uključivanje servisa za klijenta, npr.:
--   UPDATE klijenti SET ima_servis = 1 WHERE id = 1;
-- (korisnici moraju se odjaviti i ponovo prijaviti)
-- =====================================================================

USE okvir_master;

ALTER TABLE klijenti
  ADD COLUMN ima_servis TINYINT(1) NOT NULL DEFAULT 0 AFTER ima_maloprodaju;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (6, 'klijent_servis');
