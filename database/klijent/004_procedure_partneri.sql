-- =====================================================================
-- OKVIR – baza klijenta, migracija 004: procedure za partnere
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- (EXECUTE pravo za okvir_app je već dato u 002.)
-- =====================================================================

USE okvir_k0001;

DELIMITER $$

-- ---------------------------------------------------------------------
-- partneri_unos
-- Šifra se uvijek dodjeljuje automatski (00001, 00002, ...).
-- Greške vraća kao SQLSTATE '45000' sa porukom za korisnika.
-- Vraća: id i sifra novog partnera.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS partneri_unos $$
CREATE PROCEDURE partneri_unos(
  IN p_naziv              VARCHAR(200),
  IN p_puni_naziv         VARCHAR(300),
  IN p_tip                VARCHAR(20),
  IN p_vrsta_lica         VARCHAR(10),
  IN p_jib                VARCHAR(13),
  IN p_pdv_broj           VARCHAR(12),
  IN p_pdv_obveznik       TINYINT,
  IN p_adresa             VARCHAR(200),
  IN p_postanski_broj     VARCHAR(10),
  IN p_mjesto             VARCHAR(100),
  IN p_entitet            VARCHAR(4),
  IN p_drzava             CHAR(2),
  IN p_telefon            VARCHAR(50),
  IN p_email              VARCHAR(150),
  IN p_kontakt_osoba      VARCHAR(150),
  IN p_ziro_racun         VARCHAR(30),
  IN p_banka              VARCHAR(100),
  IN p_rok_placanja_dana  SMALLINT UNSIGNED,
  IN p_rabat_procenat     DECIMAL(5,2),
  IN p_kreditni_limit     DECIMAL(15,2),
  IN p_napomena           TEXT,
  IN p_korisnik_id        INT UNSIGNED,
  IN p_korisnicko_ime     VARCHAR(50),
  IN p_ip_adresa          VARCHAR(45)
)
BEGIN
  DECLARE v_sifra  VARCHAR(20);
  DECLARE v_naziv  VARCHAR(200);
  DECLARE v_jib    VARCHAR(13);
  DECLARE v_pdv    VARCHAR(12);
  DECLARE v_broj   BIGINT UNSIGNED;
  DECLARE v_id     INT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_naziv = NULLIF(TRIM(p_naziv), '');
  SET v_jib   = NULLIF(TRIM(p_jib), '');
  SET v_pdv   = NULLIF(TRIM(p_pdv_broj), '');

  -- Provjere prije upisa
  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv partnera je obavezan.';
  END IF;

  IF p_tip NOT IN ('kupac','dobavljac','kupac_dobavljac') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravan tip partnera.';
  END IF;

  IF p_vrsta_lica NOT IN ('pravno','fizicko') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravna vrsta lica.';
  END IF;

  IF p_entitet IS NOT NULL AND p_entitet NOT IN ('RS','FBIH','BD') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravan entitet.';
  END IF;

  IF v_jib IS NOT NULL AND v_jib NOT REGEXP '^[0-9]{13}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'JIB mora imati tačno 13 cifara.';
  END IF;

  IF v_pdv IS NOT NULL AND v_pdv NOT REGEXP '^[0-9]{12}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PDV broj mora imati tačno 12 cifara.';
  END IF;

  IF p_rabat_procenat < 0 OR p_rabat_procenat > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Rabat mora biti između 0 i 100%.';
  END IF;

  IF p_kreditni_limit < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kreditni limit ne može biti negativan.';
  END IF;

  START TRANSACTION;

  -- Šifra: najveća brojčana šifra + 1 (FOR UPDATE: dva korisnika
  -- u isto vrijeme ne mogu dobiti istu šifru)
  SELECT COALESCE(MAX(CAST(sifra AS UNSIGNED)), 0) + 1
    INTO v_broj
    FROM partneri
   WHERE sifra REGEXP '^[0-9]+$'
     FOR UPDATE;
  SET v_sifra = LPAD(v_broj, GREATEST(5, CHAR_LENGTH(v_broj)), '0');

  INSERT INTO partneri (
    sifra, naziv, puni_naziv, tip, vrsta_lica, jib, pdv_broj, pdv_obveznik,
    adresa, postanski_broj, mjesto, entitet, drzava,
    telefon, email, kontakt_osoba, ziro_racun, banka,
    rok_placanja_dana, rabat_procenat, kreditni_limit, napomena,
    created_by, updated_by
  ) VALUES (
    v_sifra, v_naziv, NULLIF(TRIM(p_puni_naziv), ''), p_tip, p_vrsta_lica,
    v_jib, v_pdv, COALESCE(p_pdv_obveznik, 0),
    NULLIF(TRIM(p_adresa), ''), NULLIF(TRIM(p_postanski_broj), ''),
    NULLIF(TRIM(p_mjesto), ''), p_entitet, COALESCE(NULLIF(TRIM(p_drzava), ''), 'BA'),
    NULLIF(TRIM(p_telefon), ''), NULLIF(TRIM(p_email), ''),
    NULLIF(TRIM(p_kontakt_osoba), ''), NULLIF(TRIM(p_ziro_racun), ''),
    NULLIF(TRIM(p_banka), ''),
    COALESCE(p_rok_placanja_dana, 0), COALESCE(p_rabat_procenat, 0),
    p_kreditni_limit, NULLIF(TRIM(p_napomena), ''),
    p_korisnik_id, p_korisnik_id
  );

  SET v_id = LAST_INSERT_ID();

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'partneri', v_id, 'INSERT',
         JSON_OBJECT(
           'sifra', sifra, 'naziv', naziv, 'puni_naziv', puni_naziv, 'tip', tip,
           'vrsta_lica', vrsta_lica, 'jib', jib, 'pdv_broj', pdv_broj,
           'pdv_obveznik', pdv_obveznik, 'adresa', adresa,
           'postanski_broj', postanski_broj, 'mjesto', mjesto, 'entitet', entitet,
           'drzava', drzava, 'telefon', telefon, 'email', email,
           'kontakt_osoba', kontakt_osoba, 'ziro_racun', ziro_racun, 'banka', banka,
           'rok_placanja_dana', rok_placanja_dana, 'rabat_procenat', rabat_procenat,
           'kreditni_limit', kreditni_limit
         ),
         p_ip_adresa
    FROM partneri
   WHERE id = v_id;

  COMMIT;

  SELECT v_id AS id, v_sifra AS sifra;
END $$

-- ---------------------------------------------------------------------
-- partneri_pregled
-- Svi parametri su opcioni (NULL = bez filtera):
--   p_pretraga     – dio šifre, naziva, JIB-a ili mjesta
--   p_tip          – 'kupac' ili 'dobavljac' (uključuje i 'kupac_dobavljac')
--   p_samo_aktivni – 1 = samo aktivni partneri
--   p_limit        – najviše redova (NULL = 500)
-- Obrisani partneri (deleted_at) se nikad ne prikazuju.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS partneri_pregled $$
CREATE PROCEDURE partneri_pregled(
  IN p_pretraga      VARCHAR(100),
  IN p_tip           VARCHAR(20),
  IN p_samo_aktivni  TINYINT,
  IN p_limit         INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT id, sifra, naziv, puni_naziv, tip, vrsta_lica, jib, pdv_broj, pdv_obveznik,
         adresa, mjesto, entitet, telefon, email, kontakt_osoba,
         rok_placanja_dana, rabat_procenat, kreditni_limit, aktivan
    FROM partneri
   WHERE deleted_at IS NULL
     AND (v_pretraga IS NULL
          OR sifra      LIKE CONCAT('%', v_pretraga, '%')
          OR naziv      LIKE CONCAT('%', v_pretraga, '%')
          OR puni_naziv LIKE CONCAT('%', v_pretraga, '%')
          OR jib        LIKE CONCAT('%', v_pretraga, '%')
          OR mjesto     LIKE CONCAT('%', v_pretraga, '%'))
     AND (p_tip IS NULL OR tip = p_tip OR tip = 'kupac_dobavljac')
     AND (COALESCE(p_samo_aktivni, 0) = 0 OR aktivan = 1)
   ORDER BY naziv, sifra
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (4, 'procedure_partneri');
