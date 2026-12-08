-- =====================================================================
-- OKVIR – baza klijenta, migracija 007: šifarnici država i mjesta
--
-- Država i mjesto partnera se više ne kucaju slobodno nego se biraju iz
-- šifarnika, da isto mjesto uvijek bude upisano isto.
--   * drzave  – ISO oznaka (BA, RS, HR...) + naziv
--   * mjesta  – naziv, poštanski broj, država, entitet (samo za BiH)
--   * partneri.mjesto_id – izabrano mjesto. Kolone mjesto, postanski_broj,
--     entitet i drzava u partneri ostaju i puni ih procedura iz izabranog
--     mjesta (pregledi i kalkulacija ih i dalje čitaju odatle).
--
-- Postojeći partneri: mjesto se poveže sa šifarnikom po nazivu; mjesta
-- kojih nema u šifarniku se dodaju u šifarnik (ništa se ne gubi).
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- (EXECUTE pravo za okvir_app je već dato u 002.)
-- =====================================================================

USE okvir_k0001;

-- ---------------------------------------------------------------------
-- Države
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS drzave (
  oznaka    CHAR(2)       NOT NULL,          -- ISO 3166-1 alpha-2
  naziv     VARCHAR(100)  NOT NULL,
  aktivna   TINYINT(1)    NOT NULL DEFAULT 1,
  PRIMARY KEY (oznaka),
  UNIQUE KEY uq_drzave_naziv (naziv)
) ENGINE=InnoDB;

INSERT IGNORE INTO drzave (oznaka, naziv) VALUES
  ('BA', 'Bosna i Hercegovina'),
  ('RS', 'Srbija'),
  ('HR', 'Hrvatska'),
  ('ME', 'Crna Gora'),
  ('SI', 'Slovenija'),
  ('MK', 'Sjeverna Makedonija'),
  ('AL', 'Albanija'),
  ('AT', 'Austrija'),
  ('DE', 'Njemačka'),
  ('IT', 'Italija'),
  ('HU', 'Mađarska'),
  ('CH', 'Švajcarska'),
  ('FR', 'Francuska'),
  ('NL', 'Holandija'),
  ('BE', 'Belgija'),
  ('PL', 'Poljska'),
  ('CZ', 'Češka'),
  ('SK', 'Slovačka'),
  ('BG', 'Bugarska'),
  ('RO', 'Rumunija'),
  ('GR', 'Grčka'),
  ('TR', 'Turska'),
  ('ES', 'Španija'),
  ('SE', 'Švedska'),
  ('DK', 'Danska'),
  ('GB', 'Velika Britanija'),
  ('US', 'SAD'),
  ('CN', 'Kina');

-- ---------------------------------------------------------------------
-- Mjesta
-- postanski_broj = '' kad nije poznat (ne NULL – zbog UNIQUE ključa)
-- entitet je popunjen samo za mjesta u BiH
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mjesta (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  naziv            VARCHAR(100)  NOT NULL,
  postanski_broj   VARCHAR(10)   NOT NULL DEFAULT '',
  drzava           CHAR(2)       NOT NULL,
  entitet          ENUM('RS','FBIH','BD') NULL,
  aktivno          TINYINT(1)    NOT NULL DEFAULT 1,
  created_by       INT UNSIGNED  NULL,
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_mjesta (drzava, naziv, postanski_broj),
  KEY ix_mjesta_naziv (naziv),
  CONSTRAINT fk_mjesta_drzava FOREIGN KEY (drzava) REFERENCES drzave (oznaka)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Početna lista većih mjesta u BiH (ostala se dodaju iz forme partnera).
-- PROVJERITI poštanske brojeve – ispravke idu kroz šifarnik.
INSERT IGNORE INTO mjesta (naziv, postanski_broj, drzava, entitet) VALUES
  -- Republika Srpska
  ('Banja Luka',          '78000', 'BA', 'RS'),
  ('Bijeljina',           '76300', 'BA', 'RS'),
  ('Bileća',              '89230', 'BA', 'RS'),
  ('Bratunac',            '75420', 'BA', 'RS'),
  ('Brod',                '74450', 'BA', 'RS'),
  ('Čelinac',             '78240', 'BA', 'RS'),
  ('Derventa',            '74400', 'BA', 'RS'),
  ('Doboj',               '74000', 'BA', 'RS'),
  ('Foča',                '73300', 'BA', 'RS'),
  ('Gacko',               '89240', 'BA', 'RS'),
  ('Gradiška',            '78400', 'BA', 'RS'),
  ('Istočno Sarajevo',    '71123', 'BA', 'RS'),
  ('Kneževo',             '78230', 'BA', 'RS'),
  ('Kotor Varoš',         '78220', 'BA', 'RS'),
  ('Kozarska Dubica',     '79240', 'BA', 'RS'),
  ('Laktaši',             '78250', 'BA', 'RS'),
  ('Lopare',              '75240', 'BA', 'RS'),
  ('Modriča',             '74480', 'BA', 'RS'),
  ('Mrkonjić Grad',       '70260', 'BA', 'RS'),
  ('Nevesinje',           '88280', 'BA', 'RS'),
  ('Novi Grad',           '79220', 'BA', 'RS'),
  ('Pale',                '71420', 'BA', 'RS'),
  ('Prijedor',            '79101', 'BA', 'RS'),
  ('Prnjavor',            '78430', 'BA', 'RS'),
  ('Rogatica',            '73220', 'BA', 'RS'),
  ('Šamac',               '76230', 'BA', 'RS'),
  ('Šipovo',              '70270', 'BA', 'RS'),
  ('Sokolac',             '71350', 'BA', 'RS'),
  ('Srbac',               '78420', 'BA', 'RS'),
  ('Srebrenica',          '75430', 'BA', 'RS'),
  ('Teslić',              '74270', 'BA', 'RS'),
  ('Trebinje',            '89101', 'BA', 'RS'),
  ('Ugljevik',            '76330', 'BA', 'RS'),
  ('Višegrad',            '73240', 'BA', 'RS'),
  ('Vlasenica',           '75440', 'BA', 'RS'),
  ('Zvornik',             '75400', 'BA', 'RS'),
  -- Brčko distrikt
  ('Brčko',               '76100', 'BA', 'BD'),
  -- Federacija BiH
  ('Bihać',               '77000', 'BA', 'FBIH'),
  ('Bosanska Krupa',      '77240', 'BA', 'FBIH'),
  ('Bugojno',             '70230', 'BA', 'FBIH'),
  ('Cazin',               '77220', 'BA', 'FBIH'),
  ('Čapljina',            '88300', 'BA', 'FBIH'),
  ('Goražde',             '73000', 'BA', 'FBIH'),
  ('Gračanica',           '75320', 'BA', 'FBIH'),
  ('Gradačac',            '76250', 'BA', 'FBIH'),
  ('Grude',               '88340', 'BA', 'FBIH'),
  ('Jajce',               '70101', 'BA', 'FBIH'),
  ('Kakanj',              '72240', 'BA', 'FBIH'),
  ('Kiseljak',            '71250', 'BA', 'FBIH'),
  ('Konjic',              '88400', 'BA', 'FBIH'),
  ('Livno',               '80101', 'BA', 'FBIH'),
  ('Ljubuški',            '88320', 'BA', 'FBIH'),
  ('Lukavac',             '75300', 'BA', 'FBIH'),
  ('Maglaj',              '74250', 'BA', 'FBIH'),
  ('Mostar',              '88000', 'BA', 'FBIH'),
  ('Neum',                '88390', 'BA', 'FBIH'),
  ('Novi Travnik',        '72290', 'BA', 'FBIH'),
  ('Orašje',              '76270', 'BA', 'FBIH'),
  ('Posušje',             '88240', 'BA', 'FBIH'),
  ('Sanski Most',         '79260', 'BA', 'FBIH'),
  ('Sarajevo',            '71000', 'BA', 'FBIH'),
  ('Široki Brijeg',       '88220', 'BA', 'FBIH'),
  ('Srebrenik',           '75350', 'BA', 'FBIH'),
  ('Tešanj',              '74260', 'BA', 'FBIH'),
  ('Tomislavgrad',        '80240', 'BA', 'FBIH'),
  ('Travnik',             '72270', 'BA', 'FBIH'),
  ('Tuzla',               '75000', 'BA', 'FBIH'),
  ('Velika Kladuša',      '77230', 'BA', 'FBIH'),
  ('Visoko',              '71300', 'BA', 'FBIH'),
  ('Vitez',               '72250', 'BA', 'FBIH'),
  ('Zavidovići',          '72220', 'BA', 'FBIH'),
  ('Zenica',              '72000', 'BA', 'FBIH'),
  ('Živinice',            '75270', 'BA', 'FBIH');

-- ---------------------------------------------------------------------
-- Partneri: veza na mjesto i državu
-- ---------------------------------------------------------------------

-- Države koje postojeći partneri već imaju, a nema ih u šifarniku
INSERT IGNORE INTO drzave (oznaka, naziv)
SELECT DISTINCT p.drzava, p.drzava
  FROM partneri p
 WHERE p.drzava IS NOT NULL;

-- Mjesta postojećih partnera kojih nema u šifarniku (po nazivu i državi)
INSERT IGNORE INTO mjesta (naziv, postanski_broj, drzava, entitet)
SELECT DISTINCT TRIM(p.mjesto), COALESCE(TRIM(p.postanski_broj), ''), p.drzava,
       IF(p.drzava = 'BA', p.entitet, NULL)
  FROM partneri p
 WHERE NULLIF(TRIM(p.mjesto), '') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM mjesta m
                    WHERE m.naziv = TRIM(p.mjesto) AND m.drzava = p.drzava);

ALTER TABLE partneri
  ADD COLUMN mjesto_id INT UNSIGNED NULL AFTER postanski_broj,
  ADD KEY ix_partneri_mjesto (mjesto_id),
  ADD CONSTRAINT fk_partneri_mjesto FOREIGN KEY (mjesto_id) REFERENCES mjesta (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD CONSTRAINT fk_partneri_drzava FOREIGN KEY (drzava) REFERENCES drzave (oznaka)
    ON UPDATE CASCADE ON DELETE RESTRICT;

-- Poveži postojeće partnere sa mjestom iz šifarnika
UPDATE partneri p
  JOIN mjesta m ON m.naziv = TRIM(p.mjesto) AND m.drzava = p.drzava
   SET p.mjesto_id = m.id
 WHERE p.mjesto_id IS NULL;

DELIMITER $$

-- ---------------------------------------------------------------------
-- drzave_pregled – aktivne države (BiH prva, ostale po nazivu)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS drzave_pregled $$
CREATE PROCEDURE drzave_pregled()
BEGIN
  SELECT oznaka, naziv
    FROM drzave
   WHERE aktivna = 1
   ORDER BY oznaka <> 'BA', naziv;
END $$

-- ---------------------------------------------------------------------
-- mjesta_pregled – sva aktivna mjesta (lista je mala, filtrira se u formi)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS mjesta_pregled $$
CREATE PROCEDURE mjesta_pregled()
BEGIN
  SELECT id, naziv, postanski_broj, drzava, entitet
    FROM mjesta
   WHERE aktivno = 1
   ORDER BY naziv, postanski_broj;
END $$

-- ---------------------------------------------------------------------
-- mjesta_unos – novo mjesto (iz forme partnera)
-- Za BiH je entitet obavezan, za ostale države se ne upisuje.
-- Ako isto mjesto (država + naziv + poštanski broj) već postoji – greška.
-- Vraća: novo mjesto (id, naziv, postanski_broj, drzava, entitet).
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS mjesta_unos $$
CREATE PROCEDURE mjesta_unos(
  IN p_naziv           VARCHAR(100),
  IN p_postanski_broj  VARCHAR(10),
  IN p_drzava          CHAR(2),
  IN p_entitet         VARCHAR(4),
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_naziv    VARCHAR(100);
  DECLARE v_pb       VARCHAR(10);
  DECLARE v_entitet  VARCHAR(4);
  DECLARE v_id       INT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_naziv   = NULLIF(TRIM(p_naziv), '');
  SET v_pb      = COALESCE(TRIM(p_postanski_broj), '');
  SET v_entitet = IF(p_drzava = 'BA', NULLIF(p_entitet, ''), NULL);

  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv mjesta je obavezan.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM drzave WHERE oznaka = p_drzava AND aktivna = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izaberite državu.';
  END IF;

  IF p_drzava = 'BA' AND (v_entitet IS NULL OR v_entitet NOT IN ('RS','FBIH','BD')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Za mjesto u BiH izaberite entitet.';
  END IF;

  IF EXISTS (SELECT 1 FROM mjesta
              WHERE drzava = p_drzava AND naziv = v_naziv AND postanski_broj = v_pb) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'To mjesto već postoji u šifarniku.';
  END IF;

  START TRANSACTION;

  INSERT INTO mjesta (naziv, postanski_broj, drzava, entitet, created_by)
  VALUES (v_naziv, v_pb, p_drzava, v_entitet, p_korisnik_id);

  SET v_id = LAST_INSERT_ID();

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'mjesta', v_id, 'INSERT',
          JSON_OBJECT('naziv', v_naziv, 'postanski_broj', v_pb,
                      'drzava', p_drzava, 'entitet', v_entitet),
          p_ip_adresa);

  COMMIT;

  SELECT id, naziv, postanski_broj, drzava, entitet FROM mjesta WHERE id = v_id;
END $$

-- ---------------------------------------------------------------------
-- partneri_unos (zamjenjuje verziju iz 004)
-- Umjesto slobodnog teksta za mjesto/poštanski broj/entitet/državu prima
-- p_mjesto_id; ta polja se prepisuju iz šifarnika mjesta.
-- Šifra se uvijek dodjeljuje automatski (00001, 00002, ...).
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
  IN p_mjesto_id          INT UNSIGNED,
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
  DECLARE v_sifra   VARCHAR(20);
  DECLARE v_naziv   VARCHAR(200);
  DECLARE v_jib     VARCHAR(13);
  DECLARE v_pdv     VARCHAR(12);
  DECLARE v_broj    BIGINT UNSIGNED;
  DECLARE v_id      INT UNSIGNED;
  -- iz šifarnika mjesta
  DECLARE v_mjesto  VARCHAR(100);
  DECLARE v_pb      VARCHAR(10);
  DECLARE v_drzava  CHAR(2);
  DECLARE v_entitet VARCHAR(4);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_naziv = NULLIF(TRIM(p_naziv), '');
  SET v_jib   = NULLIF(TRIM(p_jib), '');
  SET v_pdv   = NULLIF(TRIM(p_pdv_broj), '');

  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv partnera je obavezan.';
  END IF;

  IF p_tip NOT IN ('kupac','dobavljac','kupac_dobavljac') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravan tip partnera.';
  END IF;

  IF p_vrsta_lica NOT IN ('pravno','fizicko') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravna vrsta lica.';
  END IF;

  SELECT naziv, NULLIF(postanski_broj, ''), drzava, entitet
    INTO v_mjesto, v_pb, v_drzava, v_entitet
    FROM mjesta
   WHERE id = p_mjesto_id AND aktivno = 1;

  IF v_drzava IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izaberite mjesto partnera.';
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
    adresa, postanski_broj, mjesto_id, mjesto, entitet, drzava,
    telefon, email, kontakt_osoba, ziro_racun, banka,
    rok_placanja_dana, rabat_procenat, kreditni_limit, napomena,
    created_by, updated_by
  ) VALUES (
    v_sifra, v_naziv, NULLIF(TRIM(p_puni_naziv), ''), p_tip, p_vrsta_lica,
    v_jib, v_pdv, COALESCE(p_pdv_obveznik, 0),
    NULLIF(TRIM(p_adresa), ''), v_pb, p_mjesto_id, v_mjesto, v_entitet, v_drzava,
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
           'mjesto_id', mjesto_id, 'postanski_broj', postanski_broj, 'mjesto', mjesto,
           'entitet', entitet, 'drzava', drzava, 'telefon', telefon, 'email', email,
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
-- partneri_pregled (zamjenjuje verziju iz 004)
-- Dodato: postanski_broj, drzava – kalkulacija iz države zna da li je
-- dobavljač ino, a modal za izbor partnera prikazuje puno mjesto.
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
         adresa, postanski_broj, mjesto, entitet, drzava, telefon, email, kontakt_osoba,
         rok_placanja_dana, rabat_procenat, kreditni_limit, aktivan
    FROM partneri
   WHERE deleted_at IS NULL
     AND (v_pretraga IS NULL
          OR sifra      LIKE CONCAT('%', v_pretraga, '%')
          OR naziv      LIKE CONCAT('%', v_pretraga, '%')
          OR puni_naziv LIKE CONCAT('%', v_pretraga, '%')
          OR jib        LIKE CONCAT('%', v_pretraga, '%')
          OR pdv_broj   LIKE CONCAT('%', v_pretraga, '%')
          OR mjesto     LIKE CONCAT('%', v_pretraga, '%'))
     AND (p_tip IS NULL OR tip = p_tip OR tip = 'kupac_dobavljac')
     AND (COALESCE(p_samo_aktivni, 0) = 0 OR aktivan = 1)
   ORDER BY naziv, sifra
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (7, 'drzave_mjesta');
