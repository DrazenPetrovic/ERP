-- =====================================================================
-- 1) PRIPREMA – pomoćna tabela artikli_stari
-- Pokreni na bazi klijenta. Smije se pokrenuti više puta (ne briše podatke).
-- Posle ovoga pokreni dump sa INSERT INTO `artikli_stari` ...
-- (bez linija DISABLE KEYS / ENABLE KEYS / LOCK TABLES)
-- =====================================================================

USE okvir_k0001;

CREATE TABLE IF NOT EXISTS artikli_stari (
  sifra_artikla        INT            NOT NULL,
  barkod               VARCHAR(20)    NULL,
  naziv_artikla        VARCHAR(32)    NULL,
  JM                   TINYINT        NULL,
  nabavna_cijena       DECIMAL(12,5)  DEFAULT 0,
  maloprodajna_cijena  DECIMAL(10,2)  DEFAULT 0,
  zeljena_marza        DECIMAL(10,2)  DEFAULT 0,
  ogranicena_marza     DECIMAL(10,2)  DEFAULT 0,
  vrsta_artikla        TINYINT        DEFAULT 1,
  porez                DECIMAL(10,2)  NULL,
  kolicina_na_stanju   DECIMAL(12,2)  DEFAULT 0,
  PRIMARY KEY (sifra_artikla)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ako je tabela ranije napravljena sa drugim collation-om
ALTER TABLE artikli_stari CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

SELECT COUNT(*) AS trenutno_redova FROM artikli_stari;
