-- =====================================================================
-- OKVIR – baza klijenta, migracija 002: procedure za unos artikala
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta
-- (na dva mjesta: USE i GRANT na kraju).
--
-- Aplikacija (okvir_app) dobija SAMO pravo EXECUTE: ne može direktno
-- čitati ni mijenjati tabele, nego isključivo preko ovih procedura.
-- =====================================================================

USE okvir_k0001;

DELIMITER $$

-- ---------------------------------------------------------------------
-- Šifarnici potrebni formi za unos artikla
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS jedinice_mjere_pregled $$
CREATE PROCEDURE jedinice_mjere_pregled()
BEGIN
  SELECT id, oznaka, naziv, decimalna
    FROM jedinice_mjere
   WHERE aktivna = 1
   ORDER BY id;
END $$

DROP PROCEDURE IF EXISTS poreske_stope_pregled $$
CREATE PROCEDURE poreske_stope_pregled()
BEGIN
  SELECT id, naziv, stopa, fiskalna_oznaka
    FROM poreske_stope
   WHERE aktivna = 1
   ORDER BY stopa DESC, id;
END $$

DROP PROCEDURE IF EXISTS grupe_artikala_pregled $$
CREATE PROCEDURE grupe_artikala_pregled()
BEGIN
  SELECT id, sifra, naziv, nadredjena_id
    FROM grupe_artikala
   WHERE aktivna = 1 AND deleted_at IS NULL
   ORDER BY naziv;
END $$

-- ---------------------------------------------------------------------
-- artikli_unos
-- Šifra se uvijek dodjeljuje automatski (00001, 00002, ...).
-- Cijene se ovdje ne unose (ostaju 0) – postavlja ih kalkulacija.
-- Greške vraća kao SQLSTATE '45000' sa porukom za korisnika.
-- Vraća: id i sifra novog artikla.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS artikli_unos $$
CREATE PROCEDURE artikli_unos(
  IN p_naziv                VARCHAR(200),
  IN p_jedinica_mjere_id    INT UNSIGNED,
  IN p_poreska_stopa_id     INT UNSIGNED,
  IN p_barkod               VARCHAR(50),
  IN p_tip                  VARCHAR(20),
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

  -- Provjere prije upisa
  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv artikla je obavezan.';
  END IF;

  IF p_tip NOT IN ('roba','usluga','proizvod','materijal') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravan tip artikla.';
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

  -- Šifra: najveća brojčana šifra + 1 (FOR UPDATE: dva korisnika
  -- u isto vrijeme ne mogu dobiti istu šifru)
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
    sifra, barkod, naziv, opis, tip,
    jedinica_mjere_id, grupa_id, poreska_stopa_id, min_zaliha,
    created_by, updated_by
  ) VALUES (
    v_sifra, v_barkod, v_naziv, NULLIF(TRIM(p_opis), ''), p_tip,
    p_jedinica_mjere_id, p_grupa_id, p_poreska_stopa_id, p_min_zaliha,
    p_korisnik_id, p_korisnik_id
  );

  SET v_id = LAST_INSERT_ID();

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  VALUES (
    p_korisnik_id, p_korisnicko_ime, 'artikli', v_id, 'INSERT',
    JSON_OBJECT(
      'sifra', v_sifra, 'barkod', v_barkod, 'naziv', v_naziv, 'tip', p_tip,
      'jedinica_mjere_id', p_jedinica_mjere_id, 'grupa_id', p_grupa_id,
      'poreska_stopa_id', p_poreska_stopa_id,
      'min_zaliha', p_min_zaliha
    ),
    p_ip_adresa
  );

  COMMIT;

  SELECT v_id AS id, v_sifra AS sifra;
END $$

DELIMITER ;

-- Aplikacija smije samo pozivati procedure ove baze
GRANT EXECUTE ON okvir_k0001.* TO 'okvir_app'@'%';

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (2, 'procedure_artikli');
