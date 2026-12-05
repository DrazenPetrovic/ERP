-- =====================================================================
-- OKVIR – master migracija 004: entitet u kojem klijent posluje
--
-- Od entiteta zavisi rad sa fiskalnim uređajima (RS i FBiH imaju
-- različita pravila i uređaje). Za početak se razvija samo RS.
-- Pokrenuti kao root.
-- =====================================================================

USE okvir_master;

ALTER TABLE klijenti
  ADD COLUMN entitet ENUM('RS','FBIH','BD') NOT NULL DEFAULT 'RS' AFTER grad;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (4, 'klijent_entitet');
