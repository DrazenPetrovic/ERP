-- =====================================================================
-- OKVIR – master migracija 005: da li klijent radi veleprodaju i/ili
-- maloprodaju. Po ovome se u meniju prikazuju "Kalkulacija VP" i
-- "Kalkulacija MP", a server odbija unos za isključenu vrstu.
-- Pokrenuti kao root.
-- =====================================================================

USE okvir_master;

ALTER TABLE klijenti
  ADD COLUMN ima_veleprodaju TINYINT(1) NOT NULL DEFAULT 1 AFTER entitet,
  ADD COLUMN ima_maloprodaju TINYINT(1) NOT NULL DEFAULT 1 AFTER ima_veleprodaju;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (5, 'klijent_vp_mp');
