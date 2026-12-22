-- =====================================================================
-- OKVIR – baza klijenta, migracija 018: servis (servisni nalozi)
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- (EXECUTE pravo za okvir_app je već dato u 002.)
-- Potrebno samo klijentima koji imaju servis (master 006,
-- klijenti.ima_servis = 1), ali ne smeta ni ostalima.
--
-- SERVISNI NALOG
--   1. Prijem  – kupac donese uređaj: podaci o kupcu, uređaju, opis kvara.
--                Nalog dobija broj (redni broj u godini) i status 'otvoren'.
--   2. Zatvaranje – operater upisuje šta je urađeno, ugrađene dijelove,
--                ishod (popravljen / nije popravljen) i naplaćeni iznos.
--                Status postaje 'zatvoren'; zatvoren nalog se više ne mijenja.
--   Ništa se ne briše (deleted_at je predviđen, ali brisanja nema).
--   Kupac se upisuje slobodno (ime + telefon), ne mora biti partner.
--
-- Procedure:
--   servisi_unos        – prijem uređaja (novi nalog)
--   servisi_zatvaranje  – zatvaranje otvorenog naloga
--   servisi_pregled     – lista sa filterima (status, pretraga, period)
--   servisi_detalji     – jedan nalog
-- =====================================================================

USE okvir_k0001;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Servisni nalozi
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servisi (
  id                   INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  godina               SMALLINT UNSIGNED  NOT NULL,
  broj                 INT UNSIGNED       NOT NULL,
  datum_prijema        DATE               NOT NULL,
  -- kupac
  kupac_ime            VARCHAR(150)       NOT NULL,
  kupac_telefon        VARCHAR(50)        NOT NULL,
  kupac_email          VARCHAR(150)       NULL,
  -- uređaj
  vrsta_uredjaja       ENUM('telefon','tablet','sat','racunar','ostalo') NOT NULL DEFAULT 'telefon',
  marka                VARCHAR(60)        NOT NULL,
  model                VARCHAR(100)       NULL,
  imei                 VARCHAR(30)        NULL,              -- IMEI ili serijski broj
  oprema               VARCHAR(300)       NULL,              -- šta je ostavljeno uz uređaj
  stanje_uredjaja      VARCHAR(500)       NULL,              -- vidljiva oštećenja pri prijemu
  opis_kvara           VARCHAR(2000)      NOT NULL,
  procjena_cijene      DECIMAL(15,2)      NULL,
  rok_zavrsetka        DATE               NULL,
  napomena             VARCHAR(500)       NULL,
  primio               VARCHAR(150)       NULL,              -- ime operatera pri prijemu
  -- zatvaranje
  status               ENUM('otvoren','zatvoren') NOT NULL DEFAULT 'otvoren',
  datum_zatvaranja     DATE               NULL,
  ishod                ENUM('popravljen','nije_popravljen') NULL,
  izvrseni_radovi      VARCHAR(2000)      NULL,
  ugradjeni_dijelovi   VARCHAR(1000)      NULL,
  cijena_usluge        DECIMAL(15,2)      NULL,              -- naplaćeni iznos
  napomena_zatvaranja  VARCHAR(500)       NULL,
  zatvorio             VARCHAR(150)       NULL,              -- ime operatera pri zatvaranju
  zatvoreno_at         DATETIME           NULL,              -- UTC
  created_by           INT UNSIGNED       NULL,
  updated_by           INT UNSIGNED       NULL,
  created_at           DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at           DATETIME           NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_srv_godina_broj (godina, broj),
  KEY ix_srv_status_datum (status, datum_prijema),
  KEY ix_srv_datum (datum_prijema),
  KEY ix_srv_telefon (kupac_telefon)
) ENGINE=InnoDB;

DELIMITER $$

-- ---------------------------------------------------------------------
-- servisi_unos – prijem uređaja
-- Vraća: id, broj, godina novog naloga.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS servisi_unos $$
CREATE PROCEDURE servisi_unos(
  IN p_datum            DATE,
  IN p_kupac_ime        VARCHAR(150),
  IN p_kupac_telefon    VARCHAR(50),
  IN p_kupac_email      VARCHAR(150),
  IN p_vrsta_uredjaja   VARCHAR(10),
  IN p_marka            VARCHAR(60),
  IN p_model            VARCHAR(100),
  IN p_imei             VARCHAR(30),
  IN p_oprema           VARCHAR(300),
  IN p_stanje_uredjaja  VARCHAR(500),
  IN p_opis_kvara       VARCHAR(2000),
  IN p_procjena_cijene  DECIMAL(15,2),
  IN p_rok_zavrsetka    DATE,
  IN p_napomena         VARCHAR(500),
  IN p_korisnik_id      INT UNSIGNED,
  IN p_korisnicko_ime   VARCHAR(50),
  IN p_ime_korisnika    VARCHAR(150),
  IN p_ip_adresa        VARCHAR(45)
)
BEGIN
  DECLARE v_godina  SMALLINT UNSIGNED;
  DECLARE v_broj    INT UNSIGNED;
  DECLARE v_id      INT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_datum IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unesite datum prijema.';
  END IF;
  IF NULLIF(TRIM(p_kupac_ime), '') IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ime kupca je obavezno.';
  END IF;
  IF NULLIF(TRIM(p_kupac_telefon), '') IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telefon kupca je obavezan.';
  END IF;
  IF p_vrsta_uredjaja NOT IN ('telefon','tablet','sat','racunar','ostalo') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravna vrsta uređaja.';
  END IF;
  IF NULLIF(TRIM(p_marka), '') IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Marka uređaja je obavezna.';
  END IF;
  IF NULLIF(TRIM(p_opis_kvara), '') IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Opis kvara je obavezan.';
  END IF;
  IF p_procjena_cijene < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Procjena cijene ne može biti negativna.';
  END IF;
  IF p_rok_zavrsetka IS NOT NULL AND p_rok_zavrsetka < p_datum THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Rok završetka ne može biti prije datuma prijema.';
  END IF;

  SET v_godina = YEAR(p_datum);

  START TRANSACTION;

  -- Redni broj u godini (FOR UPDATE: dva operatera ne dobiju isti broj)
  SELECT COALESCE(MAX(broj), 0) + 1
    INTO v_broj
    FROM servisi
   WHERE godina = v_godina
     FOR UPDATE;

  INSERT INTO servisi (
    godina, broj, datum_prijema,
    kupac_ime, kupac_telefon, kupac_email,
    vrsta_uredjaja, marka, model, imei, oprema, stanje_uredjaja,
    opis_kvara, procjena_cijene, rok_zavrsetka, napomena, primio,
    created_by, updated_by
  ) VALUES (
    v_godina, v_broj, p_datum,
    TRIM(p_kupac_ime), TRIM(p_kupac_telefon), NULLIF(TRIM(p_kupac_email), ''),
    p_vrsta_uredjaja, TRIM(p_marka), NULLIF(TRIM(p_model), ''), NULLIF(TRIM(p_imei), ''),
    NULLIF(TRIM(p_oprema), ''), NULLIF(TRIM(p_stanje_uredjaja), ''),
    TRIM(p_opis_kvara), p_procjena_cijene, p_rok_zavrsetka, NULLIF(TRIM(p_napomena), ''),
    NULLIF(TRIM(p_ime_korisnika), ''),
    p_korisnik_id, p_korisnik_id
  );

  SET v_id = LAST_INSERT_ID();

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'servisi', v_id, 'INSERT',
         JSON_OBJECT(
           'godina', godina, 'broj', broj, 'datum_prijema', datum_prijema,
           'kupac_ime', kupac_ime, 'kupac_telefon', kupac_telefon, 'kupac_email', kupac_email,
           'vrsta_uredjaja', vrsta_uredjaja, 'marka', marka, 'model', model, 'imei', imei,
           'oprema', oprema, 'stanje_uredjaja', stanje_uredjaja, 'opis_kvara', opis_kvara,
           'procjena_cijene', procjena_cijene, 'rok_zavrsetka', rok_zavrsetka,
           'napomena', napomena
         ),
         p_ip_adresa
    FROM servisi
   WHERE id = v_id;

  COMMIT;

  SELECT v_id AS id, v_broj AS broj, v_godina AS godina;
END $$

-- ---------------------------------------------------------------------
-- servisi_zatvaranje – operater upisuje šta je urađeno
-- Samo otvoren nalog; zatvoren se više ne mijenja.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS servisi_zatvaranje $$
CREATE PROCEDURE servisi_zatvaranje(
  IN p_id                INT UNSIGNED,
  IN p_datum             DATE,
  IN p_ishod             VARCHAR(20),
  IN p_izvrseni_radovi   VARCHAR(2000),
  IN p_ugradjeni_dijelovi VARCHAR(1000),
  IN p_cijena_usluge     DECIMAL(15,2),
  IN p_napomena          VARCHAR(500),
  IN p_korisnik_id       INT UNSIGNED,
  IN p_korisnicko_ime    VARCHAR(50),
  IN p_ime_korisnika     VARCHAR(150),
  IN p_ip_adresa         VARCHAR(45)
)
BEGIN
  DECLARE v_status  VARCHAR(10);
  DECLARE v_prijem  DATE;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_datum IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unesite datum zatvaranja.';
  END IF;
  IF p_ishod NOT IN ('popravljen','nije_popravljen') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izaberite ishod servisa.';
  END IF;
  IF NULLIF(TRIM(p_izvrseni_radovi), '') IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Upišite šta je urađeno.';
  END IF;
  IF p_cijena_usluge < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cijena ne može biti negativna.';
  END IF;

  START TRANSACTION;

  SELECT status, datum_prijema
    INTO v_status, v_prijem
    FROM servisi
   WHERE id = p_id AND deleted_at IS NULL
     FOR UPDATE;

  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Servisni nalog ne postoji.';
  END IF;
  IF v_status <> 'otvoren' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Servisni nalog je već zatvoren.';
  END IF;
  IF p_datum < v_prijem THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum zatvaranja ne može biti prije datuma prijema.';
  END IF;

  UPDATE servisi
     SET status              = 'zatvoren',
         datum_zatvaranja    = p_datum,
         ishod               = p_ishod,
         izvrseni_radovi     = TRIM(p_izvrseni_radovi),
         ugradjeni_dijelovi  = NULLIF(TRIM(p_ugradjeni_dijelovi), ''),
         cijena_usluge       = p_cijena_usluge,
         napomena_zatvaranja = NULLIF(TRIM(p_napomena), ''),
         zatvorio            = NULLIF(TRIM(p_ime_korisnika), ''),
         zatvoreno_at        = UTC_TIMESTAMP(),
         updated_by          = p_korisnik_id
   WHERE id = p_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'servisi', p_id, 'UPDATE',
         JSON_OBJECT('status', 'otvoren'),
         JSON_OBJECT(
           'status', status, 'datum_zatvaranja', datum_zatvaranja, 'ishod', ishod,
           'izvrseni_radovi', izvrseni_radovi, 'ugradjeni_dijelovi', ugradjeni_dijelovi,
           'cijena_usluge', cijena_usluge, 'napomena_zatvaranja', napomena_zatvaranja
         ),
         p_ip_adresa
    FROM servisi
   WHERE id = p_id;

  COMMIT;

  SELECT p_id AS id;
END $$

-- ---------------------------------------------------------------------
-- servisi_pregled
-- Svi parametri su opcioni (NULL = bez filtera):
--   p_status    – 'otvoren' ili 'zatvoren'
--   p_pretraga  – broj naloga, ime/telefon kupca, marka/model, IMEI
--   p_datum_od / p_datum_do – po datumu prijema
--   p_limit     – najviše redova (NULL = 500, max 2000)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS servisi_pregled $$
CREATE PROCEDURE servisi_pregled(
  IN p_status    VARCHAR(10),
  IN p_pretraga  VARCHAR(100),
  IN p_datum_od  DATE,
  IN p_datum_do  DATE,
  IN p_limit     INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT id, godina, broj, datum_prijema,
         kupac_ime, kupac_telefon,
         vrsta_uredjaja, marka, model, imei,
         opis_kvara, procjena_cijene, rok_zavrsetka,
         status, datum_zatvaranja, ishod, cijena_usluge,
         primio, zatvorio
    FROM servisi
   WHERE deleted_at IS NULL
     AND (p_status IS NULL OR status = p_status)
     AND (p_datum_od IS NULL OR datum_prijema >= p_datum_od)
     AND (p_datum_do IS NULL OR datum_prijema <= p_datum_do)
     AND (v_pretraga IS NULL
          OR CONCAT(broj, '/', godina) LIKE CONCAT(v_pretraga, '%')
          OR kupac_ime     LIKE CONCAT('%', v_pretraga, '%')
          OR kupac_telefon LIKE CONCAT('%', v_pretraga, '%')
          OR marka         LIKE CONCAT('%', v_pretraga, '%')
          OR model         LIKE CONCAT('%', v_pretraga, '%')
          OR imei          LIKE CONCAT('%', v_pretraga, '%'))
   ORDER BY (status = 'otvoren') DESC, datum_prijema DESC, id DESC
   LIMIT v_limit;
END $$

-- ---------------------------------------------------------------------
-- servisi_detalji – jedan nalog (prazno ako ne postoji)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS servisi_detalji $$
CREATE PROCEDURE servisi_detalji(IN p_id INT UNSIGNED)
BEGIN
  SELECT id, godina, broj, datum_prijema,
         kupac_ime, kupac_telefon, kupac_email,
         vrsta_uredjaja, marka, model, imei, oprema, stanje_uredjaja,
         opis_kvara, procjena_cijene, rok_zavrsetka, napomena, primio,
         status, datum_zatvaranja, ishod, izvrseni_radovi, ugradjeni_dijelovi,
         cijena_usluge, napomena_zatvaranja, zatvorio,
         created_at, zatvoreno_at
    FROM servisi
   WHERE id = p_id AND deleted_at IS NULL;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (18, 'servis');
