-- =====================================================================
-- OKVIR – baza klijenta, migracija 015: nivelacija cijena + izmjena
-- transfera VP -> MP
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 014. Prije pokretanja promijeniti okvir_k0001 u bazu tog
-- klijenta. (EXECUTE pravo za okvir_app je već dato u 002.)
--
-- TRANSFER – MPC se više ne unosi:
--   MPC = VPC + PDV, zaokruženo na 2 decimale (računa procedura).
--   Ako u MP magacinu već ima tog artikla, a njegova MPC nije jednaka
--   VPC + PDV, transfer se odbija – prvo se radi nivelacija.
--
-- NIVELACIJA (usklađivanje VPC i MPC)
--   Operater bira gdje se radi:
--     'MP' – nova MPC = VPC + PDV (2 dec.); prevrednuje se roba u MP
--            magacinu (razlika po MPC sa PDV-om)
--     'VP' – nova VPC = MPC / (1 + PDV) (4 dec.); prevrednuje se roba u
--            VP magacinu (razlika po VPC bez PDV-a)
--   Količina se ne mijenja – u kartici artikla nivelacija je red bez
--   ulaza i izlaza, sa novom cijenom.
--
-- Procedure:
--   transferi_artikli   – artikli sa stanjem u VP i MP magacinu
--   transferi_unos      – zamjenjuje verziju iz 014
--   nivelacije_unos     – nivelacija za izabrane artikle (JSON)
--   nivelacije_pregled  – lista stavki nivelacija
-- =====================================================================

USE okvir_k0001;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Nivelacije – zaglavlje
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS nivelacije (
  id                INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  godina            SMALLINT UNSIGNED  NOT NULL,
  broj              INT UNSIGNED       NOT NULL,
  vrsta             ENUM('VP','MP')    NOT NULL,   -- mijenja se VPC ili MPC
  magacin_id        INT UNSIGNED       NOT NULL,   -- magacin čija se roba prevrednuje
  datum             DATE               NOT NULL,
  iznos_razlike     DECIMAL(15,2)      NOT NULL DEFAULT 0.00,
  napomena          VARCHAR(500)       NULL,
  created_by        INT UNSIGNED       NULL,
  updated_by        INT UNSIGNED       NULL,
  created_at        DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_niv_godina_broj (godina, broj),
  KEY ix_niv_datum (datum),
  CONSTRAINT fk_niv_magacin FOREIGN KEY (magacin_id) REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Stavke nivelacije
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS nivelacije_stavke (
  id              INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  nivelacija_id   INT UNSIGNED       NOT NULL,
  rb              SMALLINT UNSIGNED  NOT NULL,
  artikal_id      INT UNSIGNED       NOT NULL,
  kolicina        DECIMAL(15,3)      NOT NULL,   -- stanje u magacinu u trenutku nivelacije
  stara_cijena    DECIMAL(15,4)      NOT NULL,
  nova_cijena     DECIMAL(15,4)      NOT NULL,
  pdv_stopa       DECIMAL(5,2)       NOT NULL,
  razlika         DECIMAL(15,2)      NOT NULL,   -- kolicina * (nova - stara)
  PRIMARY KEY (id),
  UNIQUE KEY uq_ns_nivelacija_rb (nivelacija_id, rb),
  KEY ix_ns_artikal (artikal_id),
  CONSTRAINT fk_ns_nivelacija FOREIGN KEY (nivelacija_id) REFERENCES nivelacije (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ns_artikal    FOREIGN KEY (artikal_id)    REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- magacin_promet (zamjenjuje verziju iz 014) – dodata nivelacija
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

-- Nivelacija – bez ulaza/izlaza, samo nova cijena
SELECT 'NIV',
       n.id,
       ns.id,
       n.magacin_id,
       ns.artikal_id,
       n.datum,
       1,
       CONCAT('Nivelacija ', n.vrsta, ' ', n.broj, '/', n.godina),
       CAST(CONCAT(IF(n.vrsta = 'VP', 'VPC ', 'MPC '),
                   FORMAT(ns.stara_cijena, 2, 'de_DE'), ' → ',
                   FORMAT(ns.nova_cijena, 2, 'de_DE')) AS CHAR(200)),
       CAST(0 AS DECIMAL(15,3)),
       CAST(0 AS DECIMAL(15,3)),
       CAST(NULL AS DECIMAL(15,4)),
       IF(n.vrsta = 'VP', ns.nova_cijena, 0),
       IF(n.vrsta = 'MP', ns.nova_cijena, 0),
       0,
       0,
       n.created_at
  FROM nivelacije_stavke ns
  JOIN nivelacije n ON n.id = ns.nivelacija_id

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
-- transferi_artikli
-- Artikli sa zalihom (bez usluga), stanje u VP i MP magacinu,
-- MPC po transferu (VPC + PDV) i da li prvo treba nivelacija.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS transferi_artikli $$
CREATE PROCEDURE transferi_artikli(
  IN p_vp_magacin_id  INT UNSIGNED,
  IN p_mp_magacin_id  INT UNSIGNED,
  IN p_pretraga       VARCHAR(100),
  IN p_limit          INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT x.*,
         IF(x.mp_zaliha > 0 AND x.maloprodajna_cijena <> x.nova_mpc, 1, 0) AS treba_nivelacija
    FROM (
      SELECT a.id, a.sifra, a.barkod, a.naziv,
             a.vrsta_id, v.vodi_zalihu,
             jm.oznaka AS jedinica_mjere,
             ps.stopa AS stopa_pdv,
             a.nabavna_cijena, a.veleprodajna_cijena,
             COALESCE(a.maloprodajna_cijena, 0) AS maloprodajna_cijena,
             ROUND(COALESCE(a.veleprodajna_cijena, 0) * (1 + ps.stopa / 100), 2) AS nova_mpc,
             COALESCE(zv.kolicina, 0) AS zaliha,
             COALESCE(zm.kolicina, 0) AS mp_zaliha
        FROM artikli a
        JOIN vrste_artikala v  ON v.id  = a.vrsta_id
        JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
        JOIN poreske_stope  ps ON ps.id = a.poreska_stopa_id
        LEFT JOIN zalihe zv    ON zv.magacin_id = p_vp_magacin_id AND zv.artikal_id = a.id
        LEFT JOIN zalihe zm    ON zm.magacin_id = p_mp_magacin_id AND zm.artikal_id = a.id
       WHERE a.deleted_at IS NULL
         AND a.aktivan = 1
         AND v.vodi_zalihu = 1
         AND (v_pretraga IS NULL
              OR a.sifra  LIKE CONCAT('%', v_pretraga, '%')
              OR a.naziv  LIKE CONCAT('%', v_pretraga, '%')
              OR a.barkod LIKE CONCAT('%', v_pretraga, '%'))
       ORDER BY a.naziv, a.sifra
       LIMIT v_limit
    ) x;
END $$

-- ---------------------------------------------------------------------
-- transferi_unos (zamjenjuje verziju iz 014)
--
-- p_json:
-- {
--   "iz_magacin_id": 1, "u_magacin_id": 2,
--   "datum": "2026-12-15", "napomena": null,
--   "stavke": [ { "artikal_id": 10, "kolicina": "5.000" } ]
-- }
-- MPC = VPC + PDV (2 dec.). Ako MP magacin ima artikal na stanju po
-- drugoj MPC – greška, prvo nivelacija.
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
  DECLARE v_mp_stanje    DECIMAL(15,3);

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

    SET v_stopa = NULL;
    SELECT ps.stopa, v.vodi_zalihu, a.naziv, COALESCE(a.veleprodajna_cijena, 0),
           COALESCE(a.maloprodajna_cijena, 0), a.nabavna_cijena
      INTO v_stopa, v_vodi_zalihu, v_naziv, v_vpc, v_stara_mpc, v_art_nabavna
      FROM artikli a
      JOIN poreske_stope ps ON ps.id = a.poreska_stopa_id
      JOIN vrste_artikala v ON v.id  = a.vrsta_id
     WHERE a.id = v_artikal_id AND a.deleted_at IS NULL
       FOR UPDATE;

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
    IF v_vpc <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60), '" nema VPC.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF EXISTS (SELECT 1 FROM transferi_stavke
                WHERE transfer_id = v_id AND artikal_id = v_artikal_id) THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal je već na transferu.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    SET v_mpc = ROUND(v_vpc * (1 + v_stopa / 100), 2);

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

    -- MP magacin: roba na stanju po drugoj MPC -> prvo nivelacija
    SET v_mp_stanje = 0;
    SELECT kolicina INTO v_mp_stanje
      FROM zalihe
     WHERE magacin_id = v_u AND artikal_id = v_artikal_id
       FOR UPDATE;

    IF COALESCE(v_mp_stanje, 0) > 0 AND v_stara_mpc <> v_mpc THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60),
                            '" – u MP magacinu je na stanju po MPC ',
                            FORMAT(v_stara_mpc, 2, 'de_DE'), ', a VPC + PDV je ',
                            FORMAT(v_mpc, 2, 'de_DE'), '. Prvo uradite nivelaciju.');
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

  -- MPC artikla = VPC + PDV (mijenja se samo kad MP magacin nije imao robe)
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
-- nivelacije_unos
--
-- p_json:
-- {
--   "vrsta": "MP" | "VP",
--   "vp_magacin_id": 1, "mp_magacin_id": 2,
--   "datum": "2026-12-15", "napomena": null,
--   "artikli": [10, 11]
-- }
-- Nove cijene računa procedura (VPC i MPC se usklađuju):
--   MP: nova MPC = ROUND(VPC * (1 + PDV/100), 2) – roba u MP magacinu
--   VP: nova VPC = ROUND(MPC / (1 + PDV/100), 4) – roba u VP magacinu
-- Vraća: id, broj, godina, iznos_razlike.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS nivelacije_unos $$
CREATE PROCEDURE nivelacije_unos(
  IN p_json            JSON,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_id          INT UNSIGNED;
  DECLARE v_vrsta       VARCHAR(2);
  DECLARE v_vp          INT UNSIGNED;
  DECLARE v_mp          INT UNSIGNED;
  DECLARE v_magacin     INT UNSIGNED;
  DECLARE v_vp_vrsta    VARCHAR(20);
  DECLARE v_mp_vrsta    VARCHAR(20);
  DECLARE v_datum       DATE;
  DECLARE v_napomena    VARCHAR(500);
  DECLARE v_godina      SMALLINT UNSIGNED;
  DECLARE v_broj        INT UNSIGNED;
  DECLARE v_poruka      VARCHAR(255);

  DECLARE v_i  INT DEFAULT 0;
  DECLARE v_n  INT DEFAULT 0;

  DECLARE v_artikal_id  INT UNSIGNED;
  DECLARE v_naziv       VARCHAR(200);
  DECLARE v_vodi_zalihu TINYINT;
  DECLARE v_stopa       DECIMAL(5,2);
  DECLARE v_vpc         DECIMAL(15,4);
  DECLARE v_mpc         DECIMAL(15,4);
  DECLARE v_stara       DECIMAL(15,4);
  DECLARE v_nova        DECIMAL(15,4);
  DECLARE v_kolicina    DECIMAL(15,3);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_json IS NULL OR JSON_TYPE(p_json) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravni podaci nivelacije.';
  END IF;

  SET v_vrsta    = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.vrsta'));
  SET v_vp       = JSON_EXTRACT(p_json, '$.vp_magacin_id');
  SET v_mp       = JSON_EXTRACT(p_json, '$.mp_magacin_id');
  SET v_datum    = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum'));
  SET v_napomena = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.napomena'))), '');
  IF v_napomena = 'null' THEN SET v_napomena = NULL; END IF;

  IF v_vrsta IS NULL OR v_vrsta NOT IN ('VP','MP') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izaberite da li se nivelacija radi u VP ili MP magacinu.';
  END IF;
  IF v_datum IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum nivelacije je obavezan.';
  END IF;

  SELECT vrsta INTO v_vp_vrsta FROM magacini
   WHERE id = v_vp AND aktivan = 1 AND deleted_at IS NULL;
  SELECT vrsta INTO v_mp_vrsta FROM magacini
   WHERE id = v_mp AND aktivan = 1 AND deleted_at IS NULL;

  IF COALESCE(v_vp_vrsta, '') <> 'veleprodaja' OR COALESCE(v_mp_vrsta, '') <> 'maloprodaja' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravan VP ili MP magacin.';
  END IF;

  SET v_magacin = IF(v_vrsta = 'VP', v_vp, v_mp);

  IF COALESCE(JSON_TYPE(JSON_EXTRACT(p_json, '$.artikli')), '') <> 'ARRAY'
     OR JSON_LENGTH(p_json, '$.artikli') = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Nivelacija nema artikala.';
  END IF;

  START TRANSACTION;

  SET v_godina = YEAR(v_datum);
  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM nivelacije
   WHERE godina = v_godina
     FOR UPDATE;

  INSERT INTO nivelacije (godina, broj, vrsta, magacin_id, datum, napomena,
                          created_by, updated_by)
  VALUES (v_godina, v_broj, v_vrsta, v_magacin, v_datum, v_napomena,
          p_korisnik_id, p_korisnik_id);

  SET v_id = LAST_INSERT_ID();

  SET v_n = JSON_LENGTH(p_json, '$.artikli');
  SET v_i = 0;

  WHILE v_i < v_n DO
    SET v_artikal_id = JSON_EXTRACT(p_json, CONCAT('$.artikli[', v_i, ']'));

    SET v_stopa = NULL;
    SELECT ps.stopa, v.vodi_zalihu, a.naziv,
           COALESCE(a.veleprodajna_cijena, 0), COALESCE(a.maloprodajna_cijena, 0)
      INTO v_stopa, v_vodi_zalihu, v_naziv, v_vpc, v_mpc
      FROM artikli a
      JOIN poreske_stope ps ON ps.id = a.poreska_stopa_id
      JOIN vrste_artikala v ON v.id  = a.vrsta_id
     WHERE a.id = v_artikal_id AND a.deleted_at IS NULL
       FOR UPDATE;

    IF v_stopa IS NULL THEN
      SET v_poruka = CONCAT('Artikal ', v_i + 1, ' ne postoji.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF v_vodi_zalihu = 0 THEN
      SET v_poruka = CONCAT('"', LEFT(v_naziv, 60), '" je usluga – nema nivelacije.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;
    IF EXISTS (SELECT 1 FROM nivelacije_stavke
                WHERE nivelacija_id = v_id AND artikal_id = v_artikal_id) THEN
      SET v_poruka = CONCAT('"', LEFT(v_naziv, 60), '" je dva puta na nivelaciji.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_vrsta = 'MP' THEN
      IF v_vpc <= 0 THEN
        SET v_poruka = CONCAT('"', LEFT(v_naziv, 60), '" nema VPC – MPC se ne može izračunati.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;
      SET v_stara = v_mpc;
      SET v_nova  = ROUND(v_vpc * (1 + v_stopa / 100), 2);
    ELSE
      IF v_mpc <= 0 THEN
        SET v_poruka = CONCAT('"', LEFT(v_naziv, 60), '" nema MPC – VPC se ne može izračunati.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;
      SET v_stara = v_vpc;
      SET v_nova  = ROUND(v_mpc / (1 + v_stopa / 100), 4);
    END IF;

    IF v_nova = v_stara THEN
      SET v_poruka = CONCAT('"', LEFT(v_naziv, 60), '" – VPC i MPC su već usklađene.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    SET v_kolicina = 0;
    SELECT kolicina INTO v_kolicina
      FROM zalihe
     WHERE magacin_id = v_magacin AND artikal_id = v_artikal_id
       FOR UPDATE;

    INSERT INTO nivelacije_stavke (nivelacija_id, rb, artikal_id, kolicina,
                                   stara_cijena, nova_cijena, pdv_stopa, razlika)
    VALUES (v_id, v_i + 1, v_artikal_id, COALESCE(v_kolicina, 0),
            v_stara, v_nova, v_stopa,
            ROUND(COALESCE(v_kolicina, 0) * (v_nova - v_stara), 2));

    IF v_vrsta = 'MP' THEN
      UPDATE artikli SET maloprodajna_cijena = v_nova, updated_by = p_korisnik_id
       WHERE id = v_artikal_id;
    ELSE
      UPDATE artikli SET veleprodajna_cijena = v_nova, updated_by = p_korisnik_id
       WHERE id = v_artikal_id;
    END IF;

    SET v_i = v_i + 1;
  END WHILE;

  UPDATE nivelacije n
     SET n.iznos_razlike = (SELECT COALESCE(SUM(razlika), 0)
                              FROM nivelacije_stavke WHERE nivelacija_id = v_id)
   WHERE n.id = v_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'nivelacije', v_id, 'INSERT',
         JSON_OBJECT('broj', n.broj, 'godina', n.godina, 'vrsta', n.vrsta,
                     'magacin_id', n.magacin_id, 'datum', n.datum,
                     'iznos_razlike', n.iznos_razlike,
                     'stavke', (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                                   'artikal_id', artikal_id, 'kolicina', kolicina,
                                   'stara_cijena', stara_cijena, 'nova_cijena', nova_cijena))
                                  FROM nivelacije_stavke WHERE nivelacija_id = v_id)),
         p_ip_adresa
    FROM nivelacije n
   WHERE n.id = v_id;

  COMMIT;

  SELECT id, broj, godina, iznos_razlike FROM nivelacije WHERE id = v_id;
END $$

-- ---------------------------------------------------------------------
-- nivelacije_pregled – red po stavci
--   p_datum_od / p_datum_do – opciono, p_pretraga – artikal ili broj
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS nivelacije_pregled $$
CREATE PROCEDURE nivelacije_pregled(
  IN p_datum_od  DATE,
  IN p_datum_do  DATE,
  IN p_pretraga  VARCHAR(100),
  IN p_limit     INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT ns.id, n.id AS nivelacija_id, n.broj, n.godina, n.vrsta, n.datum,
         m.naziv AS magacin, a.sifra AS artikal_sifra, a.naziv AS artikal,
         jm.oznaka AS jedinica_mjere,
         ns.kolicina, ns.stara_cijena, ns.nova_cijena, ns.pdv_stopa, ns.razlika,
         n.napomena, n.created_at
    FROM nivelacije_stavke ns
    JOIN nivelacije n      ON n.id  = ns.nivelacija_id
    JOIN magacini m        ON m.id  = n.magacin_id
    JOIN artikli a         ON a.id  = ns.artikal_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
   WHERE (p_datum_od IS NULL OR n.datum >= p_datum_od)
     AND (p_datum_do IS NULL OR n.datum <= p_datum_do)
     AND (v_pretraga IS NULL
          OR a.sifra LIKE CONCAT('%', v_pretraga, '%')
          OR a.naziv LIKE CONCAT('%', v_pretraga, '%')
          OR CONCAT(n.broj, '/', n.godina) = v_pretraga)
   ORDER BY n.datum DESC, n.id DESC, ns.rb
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (15, 'nivelacije');
