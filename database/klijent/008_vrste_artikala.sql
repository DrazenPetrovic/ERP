-- =====================================================================
-- OKVIR – baza klijenta, migracija 008: vrste artikala
--
-- Vrsta artikla je osnova izvještaja, pa se čuva kao broj (TINYINT) sa
-- šifarnikom, a ne kao tekst. Brojevi su FIKSNI i isti u svim bazama
-- klijenata – izvještaji i kod se na njih oslanjaju:
--     1 = Roba      (vodi se zaliha)
--     2 = Sirovina  (vodi se zaliha)
--     3 = Usluga    (nema zalihe – ne ide na kalkulaciju)
-- Nove vrste se dodaju samo migracijom, sa sljedećim brojem (4, 5...).
--
-- Stara kolona artikli.tip (ENUM roba/usluga/proizvod/materijal) se
-- prevodi u vrsta_id i briše:  usluga -> 3, materijal -> 2, ostalo -> 1.
--
-- Grupe artikala (grupe_artikala) ostaju kako jesu – rješavaju se kasnije.
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- POSLIJE ovoga ponovo pokrenuti 006_procedure_kalkulacije.sql
-- (kalkulacija sada odbija usluge).
-- =====================================================================

USE okvir_k0001;

-- ---------------------------------------------------------------------
-- Šifarnik vrsta
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vrste_artikala (
  id            TINYINT UNSIGNED NOT NULL,          -- fiksan broj, bez AUTO_INCREMENT
  naziv         VARCHAR(50)      NOT NULL,
  vodi_zalihu   TINYINT(1)       NOT NULL DEFAULT 1, -- 0 = usluga (nema lagera)
  aktivna       TINYINT(1)       NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vrste_artikala_naziv (naziv)
) ENGINE=InnoDB;

INSERT IGNORE INTO vrste_artikala (id, naziv, vodi_zalihu) VALUES
  (1, 'Roba',     1),
  (2, 'Sirovina', 1),
  (3, 'Usluga',   0);

-- ---------------------------------------------------------------------
-- artikli.tip -> artikli.vrsta_id
-- ---------------------------------------------------------------------
ALTER TABLE artikli
  ADD COLUMN vrsta_id TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER opis;

UPDATE artikli
   SET vrsta_id = CASE tip
                    WHEN 'usluga'    THEN 3
                    WHEN 'materijal' THEN 2
                    ELSE 1
                  END;

ALTER TABLE artikli
  DROP INDEX ix_artikli_tip_aktivan,
  DROP COLUMN tip,
  ADD KEY ix_artikli_vrsta_aktivan (vrsta_id, aktivan),
  ADD CONSTRAINT fk_artikli_vrsta FOREIGN KEY (vrsta_id) REFERENCES vrste_artikala (id)
    ON UPDATE RESTRICT ON DELETE RESTRICT;

DELIMITER $$

-- ---------------------------------------------------------------------
-- vrste_artikala_pregled – za padajuće liste
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS vrste_artikala_pregled $$
CREATE PROCEDURE vrste_artikala_pregled()
BEGIN
  SELECT id, naziv, vodi_zalihu
    FROM vrste_artikala
   WHERE aktivna = 1
   ORDER BY id;
END $$

-- ---------------------------------------------------------------------
-- artikli_unos (zamjenjuje verziju iz 002)
-- p_tip (tekst) je zamijenjen sa p_vrsta_id (broj iz vrste_artikala).
-- Šifra se uvijek dodjeljuje automatski (00001, 00002, ...).
-- Cijene se ovdje ne unose (ostaju 0) – postavlja ih kalkulacija.
-- Vraća: id i sifra novog artikla.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS artikli_unos $$
CREATE PROCEDURE artikli_unos(
  IN p_naziv                VARCHAR(200),
  IN p_jedinica_mjere_id    INT UNSIGNED,
  IN p_poreska_stopa_id     INT UNSIGNED,
  IN p_barkod               VARCHAR(50),
  IN p_vrsta_id             TINYINT UNSIGNED,
  IN p_grupa_id             INT UNSIGNED,
  IN p_min_zaliha           DECIMAL(15,3),
  IN p_opis                 TEXT,
  IN p_korisnik_id          INT UNSIGNED,
  IN p_korisnicko_ime       VARCHAR(50),
  IN p_ip_adresa            VARCHAR(45)
)
BEGIN
  DECLARE v_sifra  VARCHAR(30);
  DECLARE v_barkod VARCHAR(50);
  DECLARE v_naziv  VARCHAR(200);
  DECLARE v_broj   BIGINT UNSIGNED;
  DECLARE v_id     INT UNSIGNED;
  DECLARE v_poruka VARCHAR(128);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_barkod = NULLIF(TRIM(p_barkod), '');
  SET v_naziv  = NULLIF(TRIM(p_naziv), '');

  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv artikla je obavezan.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM vrste_artikala WHERE id = p_vrsta_id AND aktivna = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izaberite vrstu artikla.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM jedinice_mjere
                  WHERE id = p_jedinica_mjere_id AND aktivna = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrana jedinica mjere ne postoji.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM poreske_stope
                  WHERE id = p_poreska_stopa_id AND aktivna = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrana poreska stopa ne postoji.';
  END IF;

  IF p_grupa_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM grupe_artikala
        WHERE id = p_grupa_id AND aktivna = 1 AND deleted_at IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrana grupa artikala ne postoji.';
  END IF;

  IF p_min_zaliha < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Minimalna zaliha ne može biti negativna.';
  END IF;

  START TRANSACTION;

  SELECT COALESCE(MAX(CAST(sifra AS UNSIGNED)), 0) + 1
    INTO v_broj
    FROM artikli
   WHERE sifra REGEXP '^[0-9]+$'
     FOR UPDATE;
  SET v_sifra = LPAD(v_broj, GREATEST(5, CHAR_LENGTH(v_broj)), '0');

  IF v_barkod IS NOT NULL AND EXISTS (SELECT 1 FROM artikli WHERE barkod = v_barkod) THEN
    SET v_poruka = CONCAT('Barkod ', v_barkod, ' je već dodijeljen drugom artiklu.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  INSERT INTO artikli (
    sifra, barkod, naziv, opis, vrsta_id,
    jedinica_mjere_id, grupa_id, poreska_stopa_id, min_zaliha,
    created_by, updated_by
  ) VALUES (
    v_sifra, v_barkod, v_naziv, NULLIF(TRIM(p_opis), ''), p_vrsta_id,
    p_jedinica_mjere_id, p_grupa_id, p_poreska_stopa_id, p_min_zaliha,
    p_korisnik_id, p_korisnik_id
  );

  SET v_id = LAST_INSERT_ID();

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  VALUES (
    p_korisnik_id, p_korisnicko_ime, 'artikli', v_id, 'INSERT',
    JSON_OBJECT(
      'sifra', v_sifra, 'barkod', v_barkod, 'naziv', v_naziv, 'vrsta_id', p_vrsta_id,
      'jedinica_mjere_id', p_jedinica_mjere_id, 'grupa_id', p_grupa_id,
      'poreska_stopa_id', p_poreska_stopa_id,
      'min_zaliha', p_min_zaliha
    ),
    p_ip_adresa
  );

  COMMIT;

  SELECT v_id AS id, v_sifra AS sifra;
END $$

-- ---------------------------------------------------------------------
-- artikli_pregled (zamjenjuje verziju iz 003)
--   p_vrsta_id – samo artikli te vrste (NULL = sve)
-- Vraća i vrsta_id, naziv vrste i vodi_zalihu (kalkulacija nudi samo
-- artikle sa zalihom).
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS artikli_pregled $$
CREATE PROCEDURE artikli_pregled(
  IN p_pretraga      VARCHAR(100),
  IN p_grupa_id      INT UNSIGNED,
  IN p_vrsta_id      TINYINT UNSIGNED,
  IN p_samo_aktivni  TINYINT,
  IN p_limit         INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT a.id,
         a.sifra,
         a.barkod,
         a.naziv,
         a.vrsta_id,
         v.naziv    AS vrsta,
         v.vodi_zalihu,
         jm.oznaka  AS jedinica_mjere,
         g.naziv    AS grupa,
         ps.naziv   AS poreska_stopa,
         ps.stopa   AS stopa_pdv,
         a.nabavna_cijena,
         a.veleprodajna_cijena,
         a.maloprodajna_cijena,
         a.min_zaliha,
         a.aktivan
    FROM artikli a
    JOIN vrste_artikala v  ON v.id  = a.vrsta_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
    JOIN poreske_stope  ps ON ps.id = a.poreska_stopa_id
    LEFT JOIN grupe_artikala g ON g.id = a.grupa_id
   WHERE a.deleted_at IS NULL
     AND (v_pretraga IS NULL
          OR a.sifra  LIKE CONCAT('%', v_pretraga, '%')
          OR a.naziv  LIKE CONCAT('%', v_pretraga, '%')
          OR a.barkod LIKE CONCAT('%', v_pretraga, '%'))
     AND (p_grupa_id IS NULL OR a.grupa_id = p_grupa_id)
     AND (p_vrsta_id IS NULL OR a.vrsta_id = p_vrsta_id)
     AND (COALESCE(p_samo_aktivni, 0) = 0 OR a.aktivan = 1)
   ORDER BY a.naziv, a.sifra
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (8, 'vrste_artikala');
