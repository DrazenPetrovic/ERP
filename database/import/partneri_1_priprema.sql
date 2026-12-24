-- =====================================================================
-- PARTNERI 1) PRIPREMA – pomoćne tabele partneri_stari i gradovi_stari
-- Pokreni na bazi klijenta. Smije se pokrenuti više puta (ne briše podatke).
-- Posle ovoga pokreni dump obje stare tabele, s tim da u dump-u zamijeniš:
--   `partneri` -> `partneri_stari`
--   `gradovi`  -> `gradovi_stari`
-- (bez linija DISABLE KEYS / ENABLE KEYS / LOCK TABLES).
-- =====================================================================

USE okvir_k0001;

CREATE TABLE IF NOT EXISTS partneri_stari (
  sifra_partnera   INT           NOT NULL,
  Naziv_partnera   VARCHAR(100)  NULL,
  adresa_partnera  VARCHAR(50)   NULL,
  sifra_grada      TINYINT       DEFAULT 1,
  JIB              VARCHAR(20)   DEFAULT '0',
  PIB              VARCHAR(20)   DEFAULT '0',
  Maticni_broj     VARCHAR(20)   DEFAULT '0',
  Valuta           INT           DEFAULT 0,
  aktivan          TINYINT(1)    DEFAULT 1,
  PRIMARY KEY (sifra_partnera)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ranija verzija ove skripte je pravila gradovi_stari sa drugim kolonama –
-- ako je takva tabela tu (nema kolonu PTT), briše se i pravi ponovo.
SET @ima_ptt = (SELECT COUNT(*) FROM information_schema.columns
                 WHERE table_schema = DATABASE()
                   AND table_name   = 'gradovi_stari'
                   AND column_name  = 'PTT');
SET @sql = IF(@ima_ptt = 0, 'DROP TABLE IF EXISTS gradovi_stari', 'DO 0');
PREPARE st FROM @sql;
EXECUTE st;
DEALLOCATE PREPARE st;

-- Ista struktura kao stara tabela gradovi (dump ulazi bez izmjena)
CREATE TABLE IF NOT EXISTS gradovi_stari (
  Sifra_grada   TINYINT      NOT NULL,
  Naziv_grada   VARCHAR(20)  NULL,
  PTT           VARCHAR(20)  NULL,
  Entitet       TINYINT      NULL COMMENT '1 RS 2 FBiH 3 Brcko',
  sifra_drzave  TINYINT      DEFAULT 0,
  PRIMARY KEY (Sifra_grada)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ako su tabele ranije napravljene sa drugim collation-om
ALTER TABLE partneri_stari CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE gradovi_stari  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Pogled: stari gradovi, očišćeni i povezani sa šifarnikom mjesta.
--   entitet_novi : 1 -> RS, 2 -> FBIH, 3 -> BD
--   drzava_novi  : BA kad je entitet poznat; inače NULL (grad se ne
--                  upisuje u mjesta, vidi provjeru 2.4)
--   mjesto_id    : mjesto istog naziva (i države); prednost ima ono sa
--                  istim poštanskim brojem. NULL = nema ga u šifarniku.
-- Ako se naziv razlikuje od naziva u šifarniku (npr. skraćen na 20 znakova),
-- ispravi ga u gradovi_stari: UPDATE gradovi_stari SET Naziv_grada = '...'
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW gradovi_stari_v AS
SELECT y.*,
       (SELECT m.id FROM mjesta m
         WHERE m.naziv = y.naziv_c
           AND m.aktivno = 1
           AND (y.drzava_novi IS NULL OR m.drzava = y.drzava_novi)
         ORDER BY m.postanski_broj = y.ptt_c DESC, m.drzava <> 'BA', m.id
         LIMIT 1) AS mjesto_id
  FROM (
    SELECT g.Sifra_grada, g.Naziv_grada, g.PTT, g.Entitet, g.sifra_drzave,
           NULLIF(REGEXP_REPLACE(TRIM(COALESCE(g.Naziv_grada, '')), ' {2,}', ' '), '')
                                                                AS naziv_c,
           REGEXP_REPLACE(COALESCE(g.PTT, ''), '[^0-9]', '')    AS ptt_c,
           CASE g.Entitet WHEN 1 THEN 'RS' WHEN 2 THEN 'FBIH' WHEN 3 THEN 'BD' END
                                                                AS entitet_novi,
           CASE WHEN g.Entitet IN (1, 2, 3) THEN 'BA' END       AS drzava_novi
      FROM gradovi_stari g
  ) y;

-- ---------------------------------------------------------------------
-- Pogled sa očišćenim podacima partnera – koriste ga provjera i prenos.
--   nova_sifra     : 1 -> 00001 (kao partneri_unos)
--   jib_novi       : 13 cifara; ako fali, a PIB ima 12 -> '4' + PIB
--   pdv_novi       : 12 cifara; ako fali, a JIB počinje sa 4 -> JIB bez prve cifre
--   mjesto_id_novi : mjesto iz gradovi_stari_v
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW partneri_stari_v AS
SELECT x.*,
       CASE WHEN x.jib_c REGEXP '^[0-9]{13}$' THEN x.jib_c
            WHEN x.pib_c REGEXP '^[0-9]{12}$' THEN CONCAT('4', x.pib_c)
       END AS jib_novi,
       CASE WHEN x.pib_c REGEXP '^[0-9]{12}$'  THEN x.pib_c
            WHEN x.jib_c REGEXP '^4[0-9]{12}$' THEN SUBSTRING(x.jib_c, 2)
       END AS pdv_novi
  FROM (
    SELECT s.sifra_partnera, s.Naziv_partnera, s.adresa_partnera, s.sifra_grada,
           s.JIB, s.PIB, s.Maticni_broj, s.Valuta, s.aktivan,
           CONVERT(LPAD(s.sifra_partnera, GREATEST(5, CHAR_LENGTH(s.sifra_partnera)), '0')
                USING utf8mb4) COLLATE utf8mb4_unicode_ci                 AS nova_sifra,
           NULLIF(REGEXP_REPLACE(TRIM(COALESCE(s.Naziv_partnera, '')), ' {2,}', ' '), '')
                                                                         AS naziv_c,
           NULLIF(REGEXP_REPLACE(TRIM(COALESCE(s.adresa_partnera, '')), ' {2,}', ' '), '')
                                                                         AS adresa_c,
           REGEXP_REPLACE(COALESCE(s.JIB, ''), '[^0-9]', '')             AS jib_c,
           REGEXP_REPLACE(COALESCE(s.PIB, ''), '[^0-9]', '')             AS pib_c,
           NULLIF(NULLIF(TRIM(s.Maticni_broj), ''), '0')                 AS mb_c,
           g.Naziv_grada                                                 AS naziv_grada,
           g.mjesto_id                                                   AS mjesto_id_novi
      FROM partneri_stari s
      LEFT JOIN gradovi_stari_v g ON g.Sifra_grada = s.sifra_grada
  ) x;

SELECT (SELECT COUNT(*) FROM partneri_stari) AS partnera_redova,
       (SELECT COUNT(*) FROM gradovi_stari)  AS gradova_redova;
