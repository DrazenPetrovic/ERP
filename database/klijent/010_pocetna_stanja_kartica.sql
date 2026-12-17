-- =====================================================================
-- OKVIR – baza klijenta, migracija 010: početna stanja i kartica artikla
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 005, 006 i 008. Prije pokretanja promijeniti okvir_k0001 u
-- bazu tog klijenta. (EXECUTE pravo za okvir_app je već dato u 002.)
--
-- POČETNA STANJA
--   Jedan red = jedan artikal u jednom magacinu (VP ili MP) za jednu
--   godinu, na dan 01.01. te godine: količina, nabavna cijena, VPC, MPC.
--   Koristi se kod prelaska u novu godinu (stanje na 31.12. postaje
--   početno stanje za 01.01.). Podatke upisuje ISKLJUČIVO procedura
--   zaključenja godine (pravi se kasnije) – u programu je samo pregled.
--
-- KAKO POČETNO STANJE UTIČE NA ZALIHE
--   Početno stanje NAJNOVIJE godine "presijeca" promet: trenutna zaliha
--   artikla u magacinu =
--       početno stanje najnovije godine
--     + sav promet (ulazi − izlazi) od 01.01. te godine.
--   Zato upis početnog stanja za 2027. ne duplira robu iz 2026. – promet
--   iz 2026. više ne ulazi u zalihu, jer je sadržan u početnom stanju.
--   Ako artikal nema nijedno početno stanje, zaliha = sav promet.
--   Procedura koja upisuje početna stanja poslije upisa poziva
--   zalihe_preracun za svaki artikal/magacin.
--
-- POGLED magacin_promet
--   Sva kretanja robe na jednom mjestu (početna stanja, kalkulacije, a
--   kasnije računi, otpremnice, nivelacije...). Iz njega čitaju kartica
--   artikla i preračun zaliha.
--   >>> SVAKI NOVI DOKUMENT KOJI MIJENJA ZALIHE MORA SE DODATI U OVAJ
--   >>> POGLED, inače ga kartica i preračun zaliha neće vidjeti.
--
-- Procedure:
--   magacini_pregled           – aktivni magacini (padajuće liste)
--   pocetna_stanja_pregled     – lista za godinu i magacin (samo pregled)
--   zalihe_preracun            – preračun zalihe jednog artikla u magacinu
--                                (koristiće ga zaključenje godine)
--   kartice_artikala_pregled   – kartica artikla za godinu (VP, MP ili oba)
-- =====================================================================

USE okvir_k0001;

-- Pogled i procedure pamte kodnu stranu veze u kojoj su napravljeni.
-- Workbench podrazumijevano radi sa utf8mb4_0900_ai_ci, a baza je
-- utf8mb4_unicode_ci – miješanje daje grešku ER_CANT_AGGREGATE_NCOLLATIONS.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Početna stanja
-- Isti artikal se u jednoj godini i magacinu pojavljuje samo jednom;
-- deleted_at je za eventualno poništavanje zaključenja godine.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pocetna_stanja (
  id               INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  godina           SMALLINT UNSIGNED  NOT NULL,          -- stanje na 01.01. ove godine
  magacin_id       INT UNSIGNED       NOT NULL,
  artikal_id       INT UNSIGNED       NOT NULL,
  kolicina         DECIMAL(15,3)      NOT NULL DEFAULT 0.000,
  nabavna_cijena   DECIMAL(15,4)      NOT NULL DEFAULT 0.0000, -- bez PDV-a
  vpc              DECIMAL(15,4)      NOT NULL DEFAULT 0.0000, -- bez PDV-a
  mpc              DECIMAL(15,4)      NOT NULL DEFAULT 0.0000, -- sa PDV-om
  napomena         VARCHAR(255)       NULL,
  created_by       INT UNSIGNED       NULL,
  updated_by       INT UNSIGNED       NULL,
  created_at       DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at       DATETIME           NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ps_godina_magacin_artikal (godina, magacin_id, artikal_id),
  KEY ix_ps_artikal (artikal_id, magacin_id, godina),
  CONSTRAINT fk_ps_magacin FOREIGN KEY (magacin_id) REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ps_artikal FOREIGN KEY (artikal_id) REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- magacin_promet – sva kretanja robe po magacinu
--   vrsta_dokumenta: 'PS' početno stanje, 'KALK' kalkulacija (i storno)
--   redoslijed: u istom danu prvo početno stanje, pa ulazi, pa izlazi
--   ulaz/izlaz: količine; storno kalkulacije je ulaz sa minusom
--   storno: 1 = storno dokument, stornirana: 1 = dokument je kasnije storniran
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW magacin_promet AS
SELECT 'PS'                                   AS vrsta_dokumenta,
       ps.id                                  AS dokument_id,
       ps.id                                  AS stavka_id,
       ps.magacin_id,
       ps.artikal_id,
       MAKEDATE(ps.godina, 1)                 AS datum,
       0                                      AS redoslijed,
       CONCAT('Početno stanje ', ps.godina)   AS dokument,
       CAST(NULL AS CHAR(200)) COLLATE utf8mb4_unicode_ci AS partner,
       ps.kolicina                            AS ulaz,
       CAST(0 AS DECIMAL(15,3))               AS izlaz,
       ps.nabavna_cijena,
       ps.vpc,
       ps.mpc,
       0                                      AS storno,
       0                                      AS stornirana,
       ps.created_at                          AS vrijeme
  FROM pocetna_stanja ps
 WHERE ps.deleted_at IS NULL

UNION ALL

SELECT 'KALK',
       k.id,
       ks.id,
       k.magacin_id,
       ks.artikal_id,
       k.datum_kalkulacije,
       1,
       CONCAT(IF(k.storno_za_id IS NULL, 'Kalkulacija ', 'Storno kalkulacije '),
              k.vrsta_kalkulacije, ' ', k.broj, '/', k.godina),
       p.naziv,
       ks.kolicina,
       CAST(0 AS DECIMAL(15,3)),
       ks.nabavna_cijena,
       ks.vpc,
       ks.mpc,
       IF(k.storno_za_id IS NULL, 0, 1),
       IF(k.status = 'stornirana', 1, 0),
       k.created_at
  FROM kalkulacije_stavke ks
  JOIN kalkulacije k ON k.id = ks.kalkulacija_id
  JOIN partneri p    ON p.id = k.dobavljac_id;

DELIMITER $$

-- ---------------------------------------------------------------------
-- magacini_pregled – aktivni magacini
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS magacini_pregled $$
CREATE PROCEDURE magacini_pregled()
BEGIN
  SELECT id, sifra, naziv, vrsta
    FROM magacini
   WHERE aktivan = 1 AND deleted_at IS NULL
   ORDER BY vrsta, sifra;
END $$

-- ---------------------------------------------------------------------
-- zalihe_preracun
-- Postavlja zalihe (količinu i prosječnu nabavnu) jednog artikla u
-- jednom magacinu iz pogleda magacin_promet (vidi zaglavlje fajla).
-- Poziva se iz procedure koja upisuje početna stanja (zaključenje
-- godine), unutar njene transakcije.
--
-- Prosječna nabavna = ponderisani prosjek početnog stanja i ulaza sa
-- važećih kalkulacija (bez storniranih i storno dokumenata) od 01.01.
-- godine početnog stanja. Ako nema ničega – ostaje postojeća.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS zalihe_preracun $$
CREATE PROCEDURE zalihe_preracun(
  IN p_magacin_id  INT UNSIGNED,
  IN p_artikal_id  INT UNSIGNED
)
BEGIN
  DECLARE v_godina    SMALLINT UNSIGNED;
  DECLARE v_od        DATE;
  DECLARE v_ps_kol    DECIMAL(15,3) DEFAULT 0;
  DECLARE v_ps_nab    DECIMAL(15,4);
  DECLARE v_promet    DECIMAL(15,3);
  DECLARE v_ul_kol    DECIMAL(15,3);
  DECLARE v_ul_vrij   DECIMAL(19,4);
  DECLARE v_prosjek   DECIMAL(15,4);

  -- Najnovije početno stanje artikla u ovom magacinu
  SELECT MAX(godina) INTO v_godina
    FROM pocetna_stanja
   WHERE magacin_id = p_magacin_id AND artikal_id = p_artikal_id
     AND deleted_at IS NULL;

  IF v_godina IS NOT NULL THEN
    SET v_od = MAKEDATE(v_godina, 1);
    SELECT kolicina, nabavna_cijena INTO v_ps_kol, v_ps_nab
      FROM pocetna_stanja
     WHERE magacin_id = p_magacin_id AND artikal_id = p_artikal_id
       AND godina = v_godina AND deleted_at IS NULL;
  ELSE
    SET v_od = '1000-01-01';
    SET v_ps_kol = 0;
    SET v_ps_nab = NULL;
  END IF;

  -- Promet poslije početnog stanja (bez samih početnih stanja)
  SELECT COALESCE(SUM(ulaz - izlaz), 0) INTO v_promet
    FROM magacin_promet
   WHERE magacin_id = p_magacin_id AND artikal_id = p_artikal_id
     AND vrsta_dokumenta <> 'PS'
     AND datum >= v_od;

  -- Važeći ulazi sa kalkulacija za prosječnu nabavnu
  SELECT COALESCE(SUM(ulaz), 0), COALESCE(SUM(ulaz * nabavna_cijena), 0)
    INTO v_ul_kol, v_ul_vrij
    FROM magacin_promet
   WHERE magacin_id = p_magacin_id AND artikal_id = p_artikal_id
     AND vrsta_dokumenta = 'KALK' AND storno = 0 AND stornirana = 0
     AND datum >= v_od;

  IF v_ps_kol + v_ul_kol > 0 THEN
    SET v_prosjek = ROUND((v_ps_kol * COALESCE(v_ps_nab, 0) + v_ul_vrij)
                          / (v_ps_kol + v_ul_kol), 4);
  ELSE
    SET v_prosjek = v_ps_nab;  -- NULL = zadržati postojeću
  END IF;

  INSERT INTO zalihe (magacin_id, artikal_id, kolicina, prosjecna_nabavna)
  VALUES (p_magacin_id, p_artikal_id, v_ps_kol + v_promet, COALESCE(v_prosjek, 0))
  ON DUPLICATE KEY UPDATE
    kolicina          = VALUES(kolicina),
    prosjecna_nabavna = COALESCE(v_prosjek, zalihe.prosjecna_nabavna);
END $$

-- ---------------------------------------------------------------------
-- pocetna_stanja_pregled
--   p_godina      – obavezno
--   p_magacin_id  – NULL = oba magacina
--   p_pretraga    – šifra, naziv ili barkod artikla
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS pocetna_stanja_pregled $$
CREATE PROCEDURE pocetna_stanja_pregled(
  IN p_godina      SMALLINT UNSIGNED,
  IN p_magacin_id  INT UNSIGNED,
  IN p_pretraga    VARCHAR(100)
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');

  SELECT ps.id, ps.godina, ps.magacin_id,
         m.naziv AS magacin, m.vrsta AS magacin_vrsta,
         ps.artikal_id, a.sifra, a.barkod, a.naziv, jm.oznaka AS jedinica_mjere,
         ps.kolicina, ps.nabavna_cijena, ps.vpc, ps.mpc, ps.napomena,
         ROUND(ps.kolicina * ps.nabavna_cijena, 2) AS nabavna_vrijednost,
         ROUND(ps.kolicina * ps.vpc, 2)            AS vp_vrijednost,
         ROUND(ps.kolicina * ps.mpc, 2)            AS mp_vrijednost,
         ps.updated_at
    FROM pocetna_stanja ps
    JOIN magacini m        ON m.id  = ps.magacin_id
    JOIN artikli a         ON a.id  = ps.artikal_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
   WHERE ps.deleted_at IS NULL
     AND ps.godina = p_godina
     AND (p_magacin_id IS NULL OR ps.magacin_id = p_magacin_id)
     AND (v_pretraga IS NULL
          OR a.sifra  LIKE CONCAT('%', v_pretraga, '%')
          OR a.naziv  LIKE CONCAT('%', v_pretraga, '%')
          OR a.barkod LIKE CONCAT('%', v_pretraga, '%'))
   ORDER BY m.vrsta, a.naziv, a.sifra;
END $$

-- ---------------------------------------------------------------------
-- Ručni unos i brisanje početnih stanja NE postoje: početna stanja puni
-- procedura zaključenja godine (prenos stanja na 31.12. u novu godinu).
-- Brišu se verzije iz ranijeg pokretanja ovog fajla.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS pocetna_stanja_unos $$
DROP PROCEDURE IF EXISTS pocetna_stanja_brisanje $$

-- ---------------------------------------------------------------------
-- kartice_artikala_pregled
--   p_artikal_id  – obavezno
--   p_godina      – obavezno; kartica ide od 01.01. do 31.12.
--   p_magacin_id  – NULL = oba magacina (VP i MP)
--
-- Vraća 3 skupa:
--   1. artikal (šifra, naziv, JM, PDV, trenutne cijene)
--   2. trenutne zalihe po magacinu (količina, prosječna nabavna)
--   3. stavke kartice hronološki. Ako magacin u toj godini nema početno
--      stanje, prvi red je 'DONOS' = stanje na kraju prethodnog perioda
--      (izračunato iz ranijeg početnog stanja i prometa).
-- Saldo (stanje poslije svakog reda) računa backend.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kartice_artikala_pregled $$
CREATE PROCEDURE kartice_artikala_pregled(
  IN p_artikal_id  INT UNSIGNED,
  IN p_godina      SMALLINT UNSIGNED,
  IN p_magacin_id  INT UNSIGNED
)
BEGIN
  DECLARE v_od DATE;
  DECLARE v_do DATE;

  SET v_od = MAKEDATE(p_godina, 1);
  SET v_do = MAKEDATE(p_godina + 1, 1);

  -- 1. Artikal
  SELECT a.id, a.sifra, a.barkod, a.naziv, jm.oznaka AS jedinica_mjere,
         ps.stopa AS stopa_pdv, v.naziv AS vrsta, v.vodi_zalihu,
         a.nabavna_cijena, a.veleprodajna_cijena, a.maloprodajna_cijena
    FROM artikli a
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
    JOIN poreske_stope ps  ON ps.id = a.poreska_stopa_id
    JOIN vrste_artikala v  ON v.id  = a.vrsta_id
   WHERE a.id = p_artikal_id AND a.deleted_at IS NULL;

  -- 2. Trenutne zalihe po magacinu
  SELECT m.id AS magacin_id, m.naziv AS magacin, m.vrsta AS magacin_vrsta,
         COALESCE(z.kolicina, 0)          AS kolicina,
         COALESCE(z.prosjecna_nabavna, 0) AS prosjecna_nabavna
    FROM magacini m
    LEFT JOIN zalihe z ON z.magacin_id = m.id AND z.artikal_id = p_artikal_id
   WHERE m.aktivan = 1 AND m.deleted_at IS NULL
     AND (p_magacin_id IS NULL OR m.id = p_magacin_id)
   ORDER BY m.vrsta, m.sifra;

  -- 3. Stavke kartice
  SELECT s.*, m.naziv AS magacin, m.vrsta AS magacin_vrsta
    FROM (
      -- Donos: magacin bez početnog stanja u ovoj godini, a sa ranijim prometom
      SELECT 'DONOS' AS vrsta_dokumenta, NULL AS dokument_id, NULL AS stavka_id,
             d.magacin_id, p_artikal_id AS artikal_id, v_od AS datum, -1 AS redoslijed,
             'Donos iz prethodnog perioda' AS dokument,
             CAST(NULL AS CHAR(200)) COLLATE utf8mb4_unicode_ci AS partner,
             d.kolicina AS ulaz, CAST(0 AS DECIMAL(15,3)) AS izlaz,
             CAST(NULL AS DECIMAL(15,4)) AS nabavna_cijena,
             CAST(NULL AS DECIMAL(15,4)) AS vpc,
             CAST(NULL AS DECIMAL(15,4)) AS mpc,
             0 AS storno, 0 AS stornirana, NULL AS vrijeme
        FROM (
          SELECT g.magacin_id,
                 COALESCE((SELECT ps.kolicina FROM pocetna_stanja ps
                            WHERE ps.magacin_id = g.magacin_id AND ps.artikal_id = p_artikal_id
                              AND ps.godina = g.godina AND ps.deleted_at IS NULL), 0)
               + COALESCE((SELECT SUM(mp.ulaz - mp.izlaz) FROM magacin_promet mp
                            WHERE mp.magacin_id = g.magacin_id AND mp.artikal_id = p_artikal_id
                              AND mp.vrsta_dokumenta <> 'PS'
                              AND mp.datum >= COALESCE(MAKEDATE(g.godina, 1), '1000-01-01')
                              AND mp.datum < v_od), 0) AS kolicina
            FROM (
              SELECT m.id AS magacin_id,
                     (SELECT MAX(ps.godina) FROM pocetna_stanja ps
                       WHERE ps.magacin_id = m.id AND ps.artikal_id = p_artikal_id
                         AND ps.godina < p_godina AND ps.deleted_at IS NULL) AS godina
                FROM magacini m
               WHERE (p_magacin_id IS NULL OR m.id = p_magacin_id)
                 AND NOT EXISTS (SELECT 1 FROM pocetna_stanja ps
                                  WHERE ps.magacin_id = m.id AND ps.artikal_id = p_artikal_id
                                    AND ps.godina = p_godina AND ps.deleted_at IS NULL)
            ) g
        ) d
       WHERE d.kolicina <> 0

      UNION ALL

      SELECT mp.vrsta_dokumenta, mp.dokument_id, mp.stavka_id,
             mp.magacin_id, mp.artikal_id, mp.datum, mp.redoslijed,
             mp.dokument, mp.partner, mp.ulaz, mp.izlaz,
             mp.nabavna_cijena, mp.vpc, mp.mpc,
             mp.storno, mp.stornirana, mp.vrijeme
        FROM magacin_promet mp
       WHERE mp.artikal_id = p_artikal_id
         AND (p_magacin_id IS NULL OR mp.magacin_id = p_magacin_id)
         AND mp.datum >= v_od AND mp.datum < v_do
    ) s
    JOIN magacini m ON m.id = s.magacin_id
   ORDER BY s.datum, s.redoslijed, s.vrijeme, s.stavka_id;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (10, 'pocetna_stanja_kartica');
