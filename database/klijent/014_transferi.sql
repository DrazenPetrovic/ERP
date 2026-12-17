-- =====================================================================
-- OKVIR – baza klijenta, migracija 014: transfer robe VP -> MP
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 012. Prije pokretanja promijeniti okvir_k0001 u bazu tog
-- klijenta. (EXECUTE pravo za okvir_app je već dato u 002.)
--
-- TRANSFER (međumagacinski prenos)
--   Za sada samo smjer veleprodajni -> maloprodajni magacin.
--   Roba izlazi iz VP magacina po prosječnoj nabavnoj cijeni VP magacina
--   i ulazi u MP magacin po istoj nabavnoj cijeni (ponderisani prosjek u
--   MP magacinu). Za svaki artikal se unosi MPC sa PDV-om – kao kod MP
--   kalkulacije, ona postaje nova maloprodajna cijena artikla.
--   U VP magacinu mora biti dovoljno robe.
--   Broj je redni broj u godini.
--
-- STORNO
--   Poseban dokument (storno_za_id = original), negativne količine;
--   roba se vraća iz MP u VP magacin (u MP mora još biti), a MPC i
--   prosječna nabavna u MP magacinu se vraćaju kao kod storna kalkulacije.
--
-- KARTICA / ZALIHE
--   Pogled magacin_promet se ponovo pravi sa dodatim transferom:
--   'TRAN' – dva reda po stavci: izlaz iz VP i ulaz u MP magacin.
--   zalihe_preracun sada računa prosječnu nabavnu i iz ulaza transferom.
--
-- Procedure:
--   transferi_unos     – upis cijelog transfera (JSON), mijenja zalihe
--   transferi_pregled  – lista sa filterima
--   transferi_detalji  – zaglavlje + stavke
--   transferi_storno   – storno dokument, vraća robu u VP magacin
-- =====================================================================

USE okvir_k0001;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Transferi – zaglavlje
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transferi (
  id                  INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  godina              SMALLINT UNSIGNED  NOT NULL,
  broj                INT UNSIGNED       NOT NULL,
  iz_magacin_id       INT UNSIGNED       NOT NULL,       -- veleprodajni
  u_magacin_id        INT UNSIGNED       NOT NULL,       -- maloprodajni
  datum               DATE               NOT NULL,
  nabavna_vrijednost  DECIMAL(15,2)      NOT NULL DEFAULT 0.00,
  vp_vrijednost       DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- po VPC bez PDV-a
  mp_vrijednost       DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- po novoj MPC sa PDV-om
  status              ENUM('zakljucen','storniran') NOT NULL DEFAULT 'zakljucen',
  storno_za_id        INT UNSIGNED       NULL,
  napomena            VARCHAR(500)       NULL,
  created_by          INT UNSIGNED       NULL,
  updated_by          INT UNSIGNED       NULL,
  created_at          DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tr_godina_broj (godina, broj),
  UNIQUE KEY uq_tr_storno (storno_za_id),
  KEY ix_tr_datum (datum),
  CONSTRAINT fk_tr_iz     FOREIGN KEY (iz_magacin_id) REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_tr_u      FOREIGN KEY (u_magacin_id)  REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_tr_storno FOREIGN KEY (storno_za_id)  REFERENCES transferi (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Stavke transfera
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transferi_stavke (
  id                     INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  transfer_id            INT UNSIGNED       NOT NULL,
  rb                     SMALLINT UNSIGNED  NOT NULL,
  artikal_id             INT UNSIGNED       NOT NULL,
  kolicina               DECIMAL(15,3)      NOT NULL,          -- na stornu negativna
  nabavna_cijena         DECIMAL(15,4)      NOT NULL,          -- prosječna nabavna VP magacina
  vpc                    DECIMAL(15,4)      NOT NULL DEFAULT 0.0000,
  mpc                    DECIMAL(15,4)      NOT NULL,          -- nova MPC sa PDV-om
  pdv_stopa              DECIMAL(5,2)       NOT NULL,
  -- stanje MP magacina i MPC prije transfera (za tačan storno)
  prethodna_kolicina     DECIMAL(15,3)      NOT NULL DEFAULT 0.000,
  prethodna_nabavna      DECIMAL(15,4)      NOT NULL DEFAULT 0.0000,
  prethodna_mpc          DECIMAL(15,4)      NOT NULL DEFAULT 0.0000,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ts_transfer_rb (transfer_id, rb),
  KEY ix_ts_artikal (artikal_id),
  CONSTRAINT fk_ts_transfer FOREIGN KEY (transfer_id) REFERENCES transferi (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ts_artikal  FOREIGN KEY (artikal_id)  REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- magacin_promet (zamjenjuje verziju iz 012) – dodat transfer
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
  JOIN partneri p    ON p.id = k.dobavljac_id

UNION ALL

-- Transfer – izlaz iz VP magacina
SELECT 'TRAN',
       t.id,
       ts.id,
       t.iz_magacin_id,
       ts.artikal_id,
       t.datum,
       1,
       CONCAT(IF(t.storno_za_id IS NULL, 'Transfer VP→MP ', 'Storno transfera VP→MP '),
              t.broj, '/', t.godina),
       CAST(CONCAT('u ', mu.naziv) AS CHAR(200)),
       CAST(0 AS DECIMAL(15,3)),
       ts.kolicina,
       ts.nabavna_cijena,
       ts.vpc,
       CAST(0 AS DECIMAL(15,4)),
       IF(t.storno_za_id IS NULL, 0, 1),
       IF(t.status = 'storniran', 1, 0),
       t.created_at
  FROM transferi_stavke ts
  JOIN transferi t ON t.id = ts.transfer_id
  JOIN magacini mu ON mu.id = t.u_magacin_id

UNION ALL

-- Transfer – ulaz u MP magacin
SELECT 'TRAN',
       t.id,
       ts.id,
       t.u_magacin_id,
       ts.artikal_id,
       t.datum,
       1,
       CONCAT(IF(t.storno_za_id IS NULL, 'Transfer VP→MP ', 'Storno transfera VP→MP '),
              t.broj, '/', t.godina),
       CAST(CONCAT('iz ', mi.naziv) AS CHAR(200)),
       ts.kolicina,
       CAST(0 AS DECIMAL(15,3)),
       ts.nabavna_cijena,
       CAST(0 AS DECIMAL(15,4)),
       ts.mpc,
       IF(t.storno_za_id IS NULL, 0, 1),
       IF(t.status = 'storniran', 1, 0),
       t.created_at
  FROM transferi_stavke ts
  JOIN transferi t ON t.id = ts.transfer_id
  JOIN magacini mi ON mi.id = t.iz_magacin_id

UNION ALL

-- Račun = izlaz robe (usluge nemaju zalihu pa ne ulaze)
SELECT 'RAC',
       r.id,
       rs.id,
       r.magacin_id,
       rs.artikal_id,
       r.datum_racuna,
       2,
       CONCAT(IF(r.storno_za_id IS NULL, 'Račun ', 'Storno računa '),
              r.vrsta_racuna, ' ', r.broj, '/', r.godina),
       COALESCE(p.naziv, 'Krajnji kupac'),
       CAST(0 AS DECIMAL(15,3)),
       rs.kolicina,
       rs.nabavna_cijena,
       IF(r.vrsta_racuna = 'VP', rs.cijena, 0),
       IF(r.vrsta_racuna = 'MP', rs.cijena, 0),
       IF(r.storno_za_id IS NULL, 0, 1),
       IF(r.status = 'storniran', 1, 0),
       r.created_at
  FROM racuni_stavke rs
  JOIN racuni r ON r.id = rs.racun_id
  LEFT JOIN partneri p ON p.id = r.partner_id
 WHERE rs.vodi_zalihu = 1;

DELIMITER $$

-- ---------------------------------------------------------------------
-- zalihe_preracun (zamjenjuje verziju iz 010)
-- Prosječna nabavna se sada računa iz važećih ulaza sa kalkulacija I
-- transfera (ulaz u MP magacin), ostalo isto kao u 010.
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

  SELECT COALESCE(SUM(ulaz - izlaz), 0) INTO v_promet
    FROM magacin_promet
   WHERE magacin_id = p_magacin_id AND artikal_id = p_artikal_id
     AND vrsta_dokumenta <> 'PS'
     AND datum >= v_od;

  SELECT COALESCE(SUM(ulaz), 0), COALESCE(SUM(ulaz * nabavna_cijena), 0)
    INTO v_ul_kol, v_ul_vrij
    FROM magacin_promet
   WHERE magacin_id = p_magacin_id AND artikal_id = p_artikal_id
     AND vrsta_dokumenta IN ('KALK','TRAN') AND ulaz > 0
     AND storno = 0 AND stornirana = 0
     AND datum >= v_od;

  IF v_ps_kol + v_ul_kol > 0 THEN
    SET v_prosjek = ROUND((v_ps_kol * COALESCE(v_ps_nab, 0) + v_ul_vrij)
                          / (v_ps_kol + v_ul_kol), 4);
  ELSE
    SET v_prosjek = v_ps_nab;
  END IF;

  INSERT INTO zalihe (magacin_id, artikal_id, kolicina, prosjecna_nabavna)
  VALUES (p_magacin_id, p_artikal_id, v_ps_kol + v_promet, COALESCE(v_prosjek, 0))
  ON DUPLICATE KEY UPDATE
    kolicina          = VALUES(kolicina),
    prosjecna_nabavna = COALESCE(v_prosjek, zalihe.prosjecna_nabavna);
END $$

-- ---------------------------------------------------------------------
-- transferi_unos
--
-- p_json:
-- {
--   "iz_magacin_id": 1, "u_magacin_id": 2,
--   "datum": "2026-12-15", "napomena": null,
--   "stavke": [ { "artikal_id": 10, "kolicina": "5.000", "mpc": "2.4500" } ]
-- }
-- Vraća: id, broj, godina.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS transferi_unos $$
CREATE PROCEDURE transferi_unos(
  IN p_json            JSON,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_id           INT UNSIGNED;
  DECLARE v_iz           INT UNSIGNED;
  DECLARE v_u            INT UNSIGNED;
  DECLARE v_iz_vrsta     VARCHAR(20);
  DECLARE v_u_vrsta      VARCHAR(20);
  DECLARE v_datum        DATE;
  DECLARE v_napomena     VARCHAR(500);
  DECLARE v_godina       SMALLINT UNSIGNED;
  DECLARE v_broj         INT UNSIGNED;
  DECLARE v_poruka       VARCHAR(255);

  DECLARE v_i  INT DEFAULT 0;
  DECLARE v_n  INT DEFAULT 0;
  DECLARE v_p  VARCHAR(60);

  DECLARE v_artikal_id   INT UNSIGNED;
  DECLARE v_naziv        VARCHAR(200);
  DECLARE v_vodi_zalihu  TINYINT;
  DECLARE v_kolicina     DECIMAL(15,3);
  DECLARE v_mpc          DECIMAL(15,4);
  DECLARE v_stopa        DECIMAL(5,2);
  DECLARE v_vpc          DECIMAL(15,4);
  DECLARE v_stara_mpc    DECIMAL(15,4);
  DECLARE v_art_nabavna  DECIMAL(15,4);
  DECLARE v_stanje       DECIMAL(15,3);
  DECLARE v_nabavna      DECIMAL(15,4);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_json IS NULL OR JSON_TYPE(p_json) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravni podaci transfera.';
  END IF;

  SET v_iz       = JSON_EXTRACT(p_json, '$.iz_magacin_id');
  SET v_u        = JSON_EXTRACT(p_json, '$.u_magacin_id');
  SET v_datum    = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum'));
  SET v_napomena = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.napomena'))), '');
  IF v_napomena = 'null' THEN SET v_napomena = NULL; END IF;

  IF v_datum IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum transfera je obavezan.';
  END IF;

  SELECT vrsta INTO v_iz_vrsta FROM magacini
   WHERE id = v_iz AND aktivan = 1 AND deleted_at IS NULL;
  SELECT vrsta INTO v_u_vrsta FROM magacini
   WHERE id = v_u AND aktivan = 1 AND deleted_at IS NULL;

  IF v_iz_vrsta IS NULL OR v_u_vrsta IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrani magacin ne postoji.';
  END IF;
  IF v_iz_vrsta <> 'veleprodaja' OR v_u_vrsta <> 'maloprodaja' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer ide samo iz veleprodajnog u maloprodajni magacin.';
  END IF;

  IF COALESCE(JSON_TYPE(JSON_EXTRACT(p_json, '$.stavke')), '') <> 'ARRAY'
     OR JSON_LENGTH(p_json, '$.stavke') = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer nema stavki.';
  END IF;

  START TRANSACTION;

  SET v_godina = YEAR(v_datum);
  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM transferi
   WHERE godina = v_godina
     FOR UPDATE;

  INSERT INTO transferi (godina, broj, iz_magacin_id, u_magacin_id, datum, napomena,
                         created_by, updated_by)
  VALUES (v_godina, v_broj, v_iz, v_u, v_datum, v_napomena, p_korisnik_id, p_korisnik_id);

  SET v_id = LAST_INSERT_ID();

  SET v_n = JSON_LENGTH(p_json, '$.stavke');
  SET v_i = 0;

  WHILE v_i < v_n DO
    SET v_p = CONCAT('$.stavke[', v_i, ']');

    SET v_artikal_id = JSON_EXTRACT(p_json, CONCAT(v_p, '.artikal_id'));
    SET v_kolicina   = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.kolicina')));
    SET v_mpc        = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.mpc')));

    SET v_stopa = NULL;
    SELECT ps.stopa, v.vodi_zalihu, a.naziv, a.veleprodajna_cijena, a.maloprodajna_cijena,
           a.nabavna_cijena
      INTO v_stopa, v_vodi_zalihu, v_naziv, v_vpc, v_stara_mpc, v_art_nabavna
      FROM artikli a
      JOIN poreske_stope ps ON ps.id = a.poreska_stopa_id
      JOIN vrste_artikala v ON v.id  = a.vrsta_id
     WHERE a.id = v_artikal_id AND a.deleted_at IS NULL;

    IF v_stopa IS NULL THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal ne postoji.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF v_vodi_zalihu = 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': usluga nema zalihu.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF v_kolicina IS NULL OR v_kolicina <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': količina mora biti veća od 0.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF v_mpc IS NULL OR v_mpc <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': unesite MPC.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF EXISTS (SELECT 1 FROM transferi_stavke
                WHERE transfer_id = v_id AND artikal_id = v_artikal_id) THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal je već na transferu.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    -- Stanje i prosječna nabavna u VP magacinu (red se zaključava)
    SET v_stanje  = 0;
    SET v_nabavna = NULL;
    SELECT kolicina, prosjecna_nabavna INTO v_stanje, v_nabavna
      FROM zalihe
     WHERE magacin_id = v_iz AND artikal_id = v_artikal_id
       FOR UPDATE;

    IF COALESCE(v_stanje, 0) < v_kolicina THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60),
                            '" – nema dovoljno u VP magacinu (stanje ',
                            TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM COALESCE(v_stanje, 0))), ').');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    INSERT INTO transferi_stavke (
      transfer_id, rb, artikal_id, kolicina, nabavna_cijena, vpc, mpc, pdv_stopa,
      prethodna_mpc
    ) VALUES (
      v_id, v_i + 1, v_artikal_id, v_kolicina,
      COALESCE(NULLIF(v_nabavna, 0), v_art_nabavna, 0), v_vpc, v_mpc, v_stopa,
      v_stara_mpc
    );

    SET v_i = v_i + 1;
  END WHILE;

  -- Stanje MP magacina prije transfera (za storno)
  UPDATE transferi_stavke ts
    LEFT JOIN zalihe z ON z.magacin_id = v_u AND z.artikal_id = ts.artikal_id
     SET ts.prethodna_kolicina = COALESCE(z.kolicina, 0),
         ts.prethodna_nabavna  = COALESCE(z.prosjecna_nabavna, 0)
   WHERE ts.transfer_id = v_id;

  -- VP magacin: izlaz
  UPDATE zalihe z
    JOIN transferi_stavke ts ON ts.artikal_id = z.artikal_id AND ts.transfer_id = v_id
     SET z.kolicina = z.kolicina - ts.kolicina
   WHERE z.magacin_id = v_iz;

  -- MP magacin: ulaz, ponderisana nabavna (prvo cijena, pa količina)
  INSERT INTO zalihe (magacin_id, artikal_id, kolicina, prosjecna_nabavna)
  SELECT v_u, artikal_id, kolicina, nabavna_cijena
    FROM transferi_stavke
   WHERE transfer_id = v_id
  ON DUPLICATE KEY UPDATE
    prosjecna_nabavna = CASE
      WHEN zalihe.kolicina <= 0 THEN VALUES(prosjecna_nabavna)
      ELSE ROUND((zalihe.kolicina * zalihe.prosjecna_nabavna
                  + VALUES(kolicina) * VALUES(prosjecna_nabavna))
                 / (zalihe.kolicina + VALUES(kolicina)), 4)
    END,
    kolicina = zalihe.kolicina + VALUES(kolicina);

  -- Nova MPC artikla (kao MP kalkulacija)
  UPDATE artikli a
    JOIN transferi_stavke ts ON ts.artikal_id = a.id AND ts.transfer_id = v_id
     SET a.maloprodajna_cijena = ts.mpc,
         a.updated_by          = p_korisnik_id;

  UPDATE transferi t
    JOIN (SELECT SUM(ROUND(kolicina * nabavna_cijena, 2)) AS nabavna,
                 SUM(ROUND(kolicina * vpc, 2))            AS vp,
                 SUM(ROUND(kolicina * mpc, 2))            AS mp
            FROM transferi_stavke
           WHERE transfer_id = v_id) s
     SET t.nabavna_vrijednost = s.nabavna,
         t.vp_vrijednost      = s.vp,
         t.mp_vrijednost      = s.mp
   WHERE t.id = v_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'transferi', v_id, 'INSERT',
         JSON_OBJECT('broj', broj, 'godina', godina, 'datum', datum,
                     'iz_magacin_id', iz_magacin_id, 'u_magacin_id', u_magacin_id,
                     'nabavna_vrijednost', nabavna_vrijednost, 'mp_vrijednost', mp_vrijednost,
                     'broj_stavki', (SELECT COUNT(*) FROM transferi_stavke WHERE transfer_id = v_id)),
         p_ip_adresa
    FROM transferi
   WHERE id = v_id;

  COMMIT;

  SELECT v_id AS id, v_broj AS broj, v_godina AS godina;
END $$

-- ---------------------------------------------------------------------
-- transferi_pregled
--   p_datum_od / p_datum_do – opciono
--   p_limit – najviše redova (NULL = 500)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS transferi_pregled $$
CREATE PROCEDURE transferi_pregled(
  IN p_datum_od  DATE,
  IN p_datum_do  DATE,
  IN p_limit     INT UNSIGNED
)
BEGIN
  -- LIMIT u MySQL-u prima samo broj ili varijablu, ne izraz
  DECLARE v_limit INT UNSIGNED;
  SET v_limit = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT t.id, t.broj, t.godina, t.datum,
         mi.naziv AS iz_magacin, mu.naziv AS u_magacin,
         t.nabavna_vrijednost, t.vp_vrijednost, t.mp_vrijednost,
         (SELECT COUNT(*) FROM transferi_stavke ts WHERE ts.transfer_id = t.id) AS broj_stavki,
         t.status, t.storno_za_id,
         CONCAT(o.broj, '/', o.godina) AS storno_za
    FROM transferi t
    JOIN magacini mi ON mi.id = t.iz_magacin_id
    JOIN magacini mu ON mu.id = t.u_magacin_id
    LEFT JOIN transferi o ON o.id = t.storno_za_id
   WHERE (p_datum_od IS NULL OR t.datum >= p_datum_od)
     AND (p_datum_do IS NULL OR t.datum <= p_datum_do)
   ORDER BY t.datum DESC, t.id DESC
   LIMIT v_limit;
END $$

-- ---------------------------------------------------------------------
-- transferi_detalji – 2 skupa: zaglavlje i stavke
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS transferi_detalji $$
CREATE PROCEDURE transferi_detalji(IN p_id INT UNSIGNED)
BEGIN
  SELECT t.*,
         mi.naziv AS iz_magacin, mu.naziv AS u_magacin,
         CONCAT(o.broj, '/', o.godina) AS storno_za,
         (SELECT CONCAT(s.broj, '/', s.godina) FROM transferi s WHERE s.storno_za_id = t.id) AS storniran_sa
    FROM transferi t
    JOIN magacini mi ON mi.id = t.iz_magacin_id
    JOIN magacini mu ON mu.id = t.u_magacin_id
    LEFT JOIN transferi o ON o.id = t.storno_za_id
   WHERE t.id = p_id;

  SELECT ts.*, a.sifra AS artikal_sifra, a.naziv AS artikal, jm.oznaka AS jedinica_mjere
    FROM transferi_stavke ts
    JOIN artikli a         ON a.id  = ts.artikal_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
   WHERE ts.transfer_id = p_id
   ORDER BY ts.rb;
END $$

-- ---------------------------------------------------------------------
-- transferi_storno
-- Storno dokument (negativne količine), roba se vraća iz MP u VP
-- magacin. U MP magacinu mora još biti sva roba sa transfera.
-- Vraća: id, broj, godina storno dokumenta.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS transferi_storno $$
CREATE PROCEDURE transferi_storno(
  IN p_id              INT UNSIGNED,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_storno_id  INT UNSIGNED;
  DECLARE v_iz         INT UNSIGNED;
  DECLARE v_u          INT UNSIGNED;
  DECLARE v_status     VARCHAR(20);
  DECLARE v_storno_za  INT UNSIGNED;
  DECLARE v_oznaka     VARCHAR(30);
  DECLARE v_godina     SMALLINT UNSIGNED;
  DECLARE v_broj       INT UNSIGNED;
  DECLARE v_datum      DATE;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT iz_magacin_id, u_magacin_id, status, storno_za_id, CONCAT(broj, '/', godina)
    INTO v_iz, v_u, v_status, v_storno_za, v_oznaka
    FROM transferi
   WHERE id = p_id
     FOR UPDATE;

  IF v_iz IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer ne postoji.';
  END IF;
  IF v_storno_za IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Storno dokument se ne može stornirati.';
  END IF;
  IF v_status = 'storniran' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Transfer je već storniran.';
  END IF;

  IF EXISTS (SELECT 1
               FROM transferi_stavke ts
               LEFT JOIN zalihe z ON z.magacin_id = v_u AND z.artikal_id = ts.artikal_id
              WHERE ts.transfer_id = p_id
                AND COALESCE(z.kolicina, 0) < ts.kolicina) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Dio robe sa ovog transfera je već prodat iz MP magacina – storno nije moguć.';
  END IF;

  SET v_datum  = UTC_DATE();
  SET v_godina = YEAR(v_datum);
  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM transferi
   WHERE godina = v_godina
     FOR UPDATE;

  INSERT INTO transferi (godina, broj, iz_magacin_id, u_magacin_id, datum,
                         nabavna_vrijednost, vp_vrijednost, mp_vrijednost,
                         status, storno_za_id, napomena, created_by, updated_by)
  SELECT v_godina, v_broj, iz_magacin_id, u_magacin_id, v_datum,
         -nabavna_vrijednost, -vp_vrijednost, -mp_vrijednost,
         'zakljucen', id, CONCAT('Storno transfera ', v_oznaka), p_korisnik_id, p_korisnik_id
    FROM transferi
   WHERE id = p_id;

  SET v_storno_id = LAST_INSERT_ID();

  INSERT INTO transferi_stavke (
    transfer_id, rb, artikal_id, kolicina, nabavna_cijena, vpc, mpc, pdv_stopa,
    prethodna_kolicina, prethodna_nabavna, prethodna_mpc
  )
  SELECT v_storno_id, ts.rb, ts.artikal_id, -ts.kolicina, ts.nabavna_cijena, ts.vpc, ts.mpc,
         ts.pdv_stopa, COALESCE(z.kolicina, 0), COALESCE(z.prosjecna_nabavna, 0),
         a.maloprodajna_cijena
    FROM transferi_stavke ts
    JOIN artikli a ON a.id = ts.artikal_id
    LEFT JOIN zalihe z ON z.magacin_id = v_u AND z.artikal_id = ts.artikal_id
   WHERE ts.transfer_id = p_id;

  -- MP magacin: prosječna nabavna se vraća (kao storno kalkulacije), pa količina
  UPDATE zalihe z
    JOIN transferi_stavke ts ON ts.artikal_id = z.artikal_id AND ts.transfer_id = p_id
     SET z.prosjecna_nabavna = CASE
           WHEN z.kolicina - ts.kolicina <= 0 THEN ts.prethodna_nabavna
           WHEN z.kolicina = ts.prethodna_kolicina + ts.kolicina THEN ts.prethodna_nabavna
           ELSE GREATEST(0, ROUND((z.kolicina * z.prosjecna_nabavna - ts.kolicina * ts.nabavna_cijena)
                                  / (z.kolicina - ts.kolicina), 4))
         END
   WHERE z.magacin_id = v_u;

  UPDATE zalihe z
    JOIN transferi_stavke ts ON ts.artikal_id = z.artikal_id AND ts.transfer_id = p_id
     SET z.kolicina = z.kolicina - ts.kolicina
   WHERE z.magacin_id = v_u;

  -- VP magacin: roba se vraća po nabavnoj sa transfera
  INSERT INTO zalihe (magacin_id, artikal_id, kolicina, prosjecna_nabavna)
  SELECT v_iz, artikal_id, kolicina, nabavna_cijena
    FROM transferi_stavke
   WHERE transfer_id = p_id
  ON DUPLICATE KEY UPDATE
    prosjecna_nabavna = CASE
      WHEN zalihe.kolicina <= 0 THEN VALUES(prosjecna_nabavna)
      ELSE ROUND((zalihe.kolicina * zalihe.prosjecna_nabavna
                  + VALUES(kolicina) * VALUES(prosjecna_nabavna))
                 / (zalihe.kolicina + VALUES(kolicina)), 4)
    END,
    kolicina = zalihe.kolicina + VALUES(kolicina);

  -- MPC se vraća samo ako je još ona sa ovog transfera
  UPDATE artikli a
    JOIN transferi_stavke ts ON ts.artikal_id = a.id AND ts.transfer_id = p_id
     SET a.maloprodajna_cijena = IF(a.maloprodajna_cijena = ts.mpc, ts.prethodna_mpc,
                                    a.maloprodajna_cijena),
         a.updated_by = p_korisnik_id;

  UPDATE transferi SET status = 'storniran', updated_by = p_korisnik_id WHERE id = p_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'transferi', p_id, 'UPDATE',
          JSON_OBJECT('status', 'zakljucen'),
          JSON_OBJECT('status', 'storniran', 'storno_id', v_storno_id,
                      'storno', CONCAT(v_broj, '/', v_godina)),
          p_ip_adresa);

  COMMIT;

  SELECT v_storno_id AS id, v_broj AS broj, v_godina AS godina;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (14, 'transferi');
