-- =====================================================================
-- OKVIR – baza klijenta, migracija 011: kartica partnera
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 005, 006, 007 i 010. Prije pokretanja promijeniti okvir_k0001
-- u bazu tog klijenta. (EXECUTE pravo za okvir_app je već dato u 002.)
--
-- Logika je ista kao kod kartice artikla (010):
--
-- DUGUJE / POTRAŽUJE (gledano iz knjiga klijenta)
--   duguje    – partner nam duguje više: naš izlazni račun kupcu,
--               naša isplata dobavljaču
--   potrazuje – mi partneru dugujemo više: ulazna faktura dobavljača
--               (kalkulacija, račun zavisnog troška), uplata kupca
--   saldo = duguje − potražuje
--     > 0  partner duguje nama (potraživanje)
--     < 0  mi dugujemo partneru (obaveza)
--
-- POČETNA STANJA PARTNERA
--   Jedan red = jedan partner za jednu godinu, na dan 01.01. Upisuje ih
--   ISKLJUČIVO procedura zaključenja godine (pravi se kasnije), kao i
--   početna stanja artikala. Početno stanje NAJNOVIJE godine "presijeca"
--   promet: saldo partnera = početno stanje + promet od 01.01. te godine.
--
-- POGLED partneri_promet
--   Sva finansijska kretanja po partneru na jednom mjestu (početna stanja,
--   kalkulacije, računi zavisnih troškova, a kasnije izlazni računi,
--   uplate, isplate, izvodi...).
--   >>> SVAKI NOVI DOKUMENT KOJI MIJENJA DUG/POTRAŽIVANJE PARTNERA MORA
--   >>> SE DODATI U OVAJ POGLED, inače ga kartica partnera neće vidjeti.
--
-- Procedure:
--   kartice_partnera_pregled  – kartica partnera za godinu
-- =====================================================================

USE okvir_k0001;

-- Vidi 010: pogled i procedure pamte kodnu stranu veze.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Početna stanja partnera
-- duguje i potrazuje se čuvaju odvojeno (kako stoje u knjigama na 31.12.);
-- saldo početnog stanja = duguje − potrazuje.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pocetna_stanja_partnera (
  id           INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  godina       SMALLINT UNSIGNED  NOT NULL,          -- stanje na 01.01. ove godine
  partner_id   INT UNSIGNED       NOT NULL,
  duguje       DECIMAL(15,2)      NOT NULL DEFAULT 0.00,
  potrazuje    DECIMAL(15,2)      NOT NULL DEFAULT 0.00,
  napomena     VARCHAR(255)       NULL,
  created_by   INT UNSIGNED       NULL,
  updated_by   INT UNSIGNED       NULL,
  created_at   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   DATETIME           NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_psp_godina_partner (godina, partner_id),
  KEY ix_psp_partner (partner_id, godina),
  CONSTRAINT fk_psp_partner FOREIGN KEY (partner_id) REFERENCES partneri (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- partneri_promet – sva finansijska kretanja po partneru
--   vrsta_dokumenta: 'PS' početno stanje, 'KALK' kalkulacija (faktura
--                    dobavljača), 'ZT' račun zavisnog troška
--   datum:        datum knjiženja (kod kalkulacije datum kalkulacije, kao
--                 na kartici artikla; storno je na datum storna)
--   datum_valute: rok plaćanja; NULL za početno stanje
--   broj_veze:    broj fakture/računa partnera
--   storno: 1 = storno dokument (iznosi sa minusom),
--   stornirana: 1 = dokument je kasnije storniran
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW partneri_promet AS
SELECT 'PS'                                   AS vrsta_dokumenta,
       ps.id                                  AS dokument_id,
       ps.id                                  AS stavka_id,
       ps.partner_id,
       MAKEDATE(ps.godina, 1)                 AS datum,
       CAST(NULL AS DATE)                     AS datum_valute,
       0                                      AS redoslijed,
       CONCAT('Početno stanje ', ps.godina)   AS dokument,
       CAST(NULL AS CHAR(50)) COLLATE utf8mb4_unicode_ci AS broj_veze,
       ps.duguje,
       ps.potrazuje,
       0                                      AS storno,
       0                                      AS stornirana,
       ps.created_at                          AS vrijeme
  FROM pocetna_stanja_partnera ps
 WHERE ps.deleted_at IS NULL

UNION ALL

-- Kalkulacija = ulazna faktura dobavljača za robu
SELECT 'KALK',
       k.id,
       k.id,
       k.dobavljac_id,
       k.datum_kalkulacije,
       k.datum_valute,
       1,
       CONCAT(IF(k.storno_za_id IS NULL, 'Kalkulacija ', 'Storno kalkulacije '),
              k.vrsta_kalkulacije, ' ', k.broj, '/', k.godina),
       k.broj_fakture,
       CAST(0 AS DECIMAL(15,2)),
       k.za_placanje,
       IF(k.storno_za_id IS NULL, 0, 1),
       IF(k.status = 'stornirana', 1, 0),
       k.created_at
  FROM kalkulacije k

UNION ALL

-- Račun zavisnog troška (prevoznik, špediter...) uz kalkulaciju.
-- Rok plaćanja = datum računa + rok plaćanja partnera.
SELECT 'ZT',
       k.id,
       kt.id,
       kt.partner_id,
       k.datum_kalkulacije,
       DATE_ADD(kt.datum_racuna, INTERVAL p.rok_placanja_dana DAY),
       1,
       CONCAT(IF(k.storno_za_id IS NULL, 'Trošak uz kalkulaciju ', 'Storno troška uz kalkulaciju '),
              k.vrsta_kalkulacije, ' ', k.broj, '/', k.godina),
       kt.broj_racuna,
       CAST(0 AS DECIMAL(15,2)),
       kt.za_placanje,
       IF(k.storno_za_id IS NULL, 0, 1),
       IF(k.status = 'stornirana', 1, 0),
       k.created_at
  FROM kalkulacije_troskovi kt
  JOIN kalkulacije k ON k.id = kt.kalkulacija_id
  JOIN partneri p    ON p.id = kt.partner_id;

DELIMITER $$

-- ---------------------------------------------------------------------
-- kartice_partnera_pregled
--   p_partner_id  – obavezno
--   p_godina      – obavezno; kartica ide od 01.01. do 31.12.
--
-- Vraća 3 skupa:
--   1. partner (osnovni podaci, rok plaćanja, kreditni limit)
--   2. stanje danas: ukupni saldo (najnovije početno stanje + sav promet
--      poslije njega) i nedospjeli iznosi (valuta poslije današnjeg dana),
--      iz kojih backend računa dospjeli dug/potraživanje
--   3. stavke kartice hronološki. Ako partner u toj godini nema početno
--      stanje, prvi red je 'DONOS' = saldo na kraju prethodnog perioda.
-- Saldo (poslije svakog reda) računa backend.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kartice_partnera_pregled $$
CREATE PROCEDURE kartice_partnera_pregled(
  IN p_partner_id  INT UNSIGNED,
  IN p_godina      SMALLINT UNSIGNED
)
BEGIN
  DECLARE v_od      DATE;
  DECLARE v_do      DATE;
  DECLARE v_ps_god  SMALLINT UNSIGNED;
  DECLARE v_ps_od   DATE;

  SET v_od = MAKEDATE(p_godina, 1);
  SET v_do = MAKEDATE(p_godina + 1, 1);

  -- 1. Partner
  SELECT id, sifra, naziv, puni_naziv, tip, jib, pdv_broj,
         adresa, postanski_broj, mjesto, telefon, email,
         rok_placanja_dana, kreditni_limit, aktivan
    FROM partneri
   WHERE id = p_partner_id AND deleted_at IS NULL;

  -- 2. Stanje danas (od najnovijeg početnog stanja)
  SELECT MAX(godina) INTO v_ps_god
    FROM pocetna_stanja_partnera
   WHERE partner_id = p_partner_id AND deleted_at IS NULL;
  SET v_ps_od = COALESCE(MAKEDATE(v_ps_god, 1), '1000-01-01');

  SELECT COALESCE(SUM(pp.duguje - pp.potrazuje), 0) AS saldo,
         COALESCE(SUM(IF(pp.datum_valute > CURDATE(), pp.duguje, 0)), 0)    AS nedospjelo_duguje,
         COALESCE(SUM(IF(pp.datum_valute > CURDATE(), pp.potrazuje, 0)), 0) AS nedospjelo_potrazuje
    FROM partneri_promet pp
   WHERE pp.partner_id = p_partner_id
     AND ((pp.vrsta_dokumenta = 'PS' AND pp.datum = v_ps_od)
          OR (pp.vrsta_dokumenta <> 'PS' AND pp.datum >= v_ps_od));

  -- 3. Stavke kartice
  SELECT s.*
    FROM (
      -- Donos: nema početnog stanja u ovoj godini, a ima ranijeg prometa.
      -- Saldo donosa ide na duguje (ako je pozitivan) ili potražuje.
      SELECT 'DONOS' AS vrsta_dokumenta, NULL AS dokument_id, NULL AS stavka_id,
             p_partner_id AS partner_id, v_od AS datum,
             CAST(NULL AS DATE) AS datum_valute, -1 AS redoslijed,
             'Donos iz prethodnog perioda' AS dokument,
             CAST(NULL AS CHAR(50)) COLLATE utf8mb4_unicode_ci AS broj_veze,
             CAST(GREATEST(d.saldo, 0) AS DECIMAL(15,2))  AS duguje,
             CAST(GREATEST(-d.saldo, 0) AS DECIMAL(15,2)) AS potrazuje,
             0 AS storno, 0 AS stornirana, NULL AS vrijeme
        FROM (
          SELECT COALESCE((SELECT ps.duguje - ps.potrazuje FROM pocetna_stanja_partnera ps
                            WHERE ps.partner_id = p_partner_id
                              AND ps.godina = g.godina AND ps.deleted_at IS NULL), 0)
               + COALESCE((SELECT SUM(pp.duguje - pp.potrazuje) FROM partneri_promet pp
                            WHERE pp.partner_id = p_partner_id
                              AND pp.vrsta_dokumenta <> 'PS'
                              AND pp.datum >= COALESCE(MAKEDATE(g.godina, 1), '1000-01-01')
                              AND pp.datum < v_od), 0) AS saldo
            FROM (
              SELECT (SELECT MAX(ps.godina) FROM pocetna_stanja_partnera ps
                       WHERE ps.partner_id = p_partner_id
                         AND ps.godina < p_godina AND ps.deleted_at IS NULL) AS godina
                FROM DUAL
               WHERE NOT EXISTS (SELECT 1 FROM pocetna_stanja_partnera ps
                                  WHERE ps.partner_id = p_partner_id
                                    AND ps.godina = p_godina AND ps.deleted_at IS NULL)
            ) g
        ) d
       WHERE d.saldo <> 0

      UNION ALL

      SELECT pp.vrsta_dokumenta, pp.dokument_id, pp.stavka_id, pp.partner_id,
             pp.datum, pp.datum_valute, pp.redoslijed, pp.dokument, pp.broj_veze,
             pp.duguje, pp.potrazuje, pp.storno, pp.stornirana, pp.vrijeme
        FROM partneri_promet pp
       WHERE pp.partner_id = p_partner_id
         AND pp.datum >= v_od AND pp.datum < v_do
    ) s
   ORDER BY s.datum, s.redoslijed, s.vrijeme, s.stavka_id;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (11, 'kartica_partnera');
