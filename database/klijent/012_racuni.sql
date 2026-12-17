-- =====================================================================
-- OKVIR – baza klijenta, migracija 012: računi (VP i MP) + fiskalizacija
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 005, 006, 008, 010 i 011. Prije pokretanja promijeniti
-- okvir_k0001 u bazu tog klijenta. (EXECUTE pravo za okvir_app je već
-- dato u 002.)
--
-- VRSTE RAČUNA
--   VP – veleprodajni račun: roba izlazi iz VELEPRODAJNOG magacina,
--        cijena se unosi kao VPC bez PDV-a, kupac (partner) je obavezan.
--   MP – maloprodajni račun: roba izlazi iz MALOPRODAJNOG magacina,
--        cijena se unosi kao MPC sa PDV-om, kupac nije obavezan.
--   Broj računa je redni broj u godini, posebno za VP i posebno za MP.
--
-- OBRAČUN STAVKE (isto kao fiskalni uređaj, da se iznosi slažu u feningu)
--   Osnova je jedinična cijena SA PDV-om, poslije rabata, na 2 decimale:
--     VP: cijena_sa_pdv = ROUND(VPC × (1 − rabat) × (1 + PDV), 2)
--     MP: cijena_sa_pdv = ROUND(MPC × (1 − rabat), 2)
--     iznos     = ROUND(količina × cijena_sa_pdv, 2)      (sa PDV-om)
--     osnovica  = ROUND(iznos / (1 + PDV), 2)
--     iznos_pdv = iznos − osnovica
--   Fiskalni uređaj dobija istu jediničnu cijenu i isti iznos.
--
-- ZALIHE
--   Zaključenje računa skida robu sa zalihe magacina računa (usluge se
--   ne skidaju). Ako na stanju nema dovoljno – račun se odbija.
--   Stavka pamti prosječnu nabavnu cijenu u trenutku prodaje (RUC i storno).
--
-- STORNO
--   Poseban dokument (storno_za_id = original), negativne količine i
--   iznosi, roba se vraća na stanje. Fiskalno: refundacija (Refund) sa
--   referencom na fiskalni broj originala – radi je frontend preko ESIR-a.
--
-- FISKALIZACIJA (fiskalni_status)
--   ceka              – sačuvan, još nije poslat ili nije bilo odgovora
--   fiskalizovan      – ESIR je vratio fiskalni broj
--   greska            – ESIR je odbio / greška; može se ponoviti
--   bez_fiskalizacije – ne fiskalizuje se (storno nefiskalizovanog računa)
--   Račun se prvo sačuva u bazu, pa se fiskalizuje (browser -> ESIR na
--   lokalnoj mreži klijenta), pa se fiskalni podaci upisuju procedurom
--   racuni_fiskalizacija_upis.
--
-- KARTICE
--   Pogledi magacin_promet (010) i partneri_promet (011) se ovdje
--   ponovo prave, sa dodatim računima:
--     magacin_promet:  'RAC' – izlaz robe (storno = izlaz sa minusom)
--     partneri_promet: 'RAC'  – račun kupcu (duguje)
--                      'NAPL' – naplata odmah (gotovina, kartica, ček,
--                               vaučer...) – sve osim virmana (potražuje)
--
-- Procedure:
--   racuni_artikli              – artikli sa zalihom u izabranom magacinu
--   racuni_unos                 – upis cijelog računa (JSON), skida zalihe
--   racuni_pregled              – lista sa filterima
--   racuni_detalji              – zaglavlje + stavke (+ podaci originala)
--   racuni_storno               – storno dokument, vraća robu na stanje
--   racuni_fiskalizacija_upis   – upis rezultata fiskalizacije
-- =====================================================================

USE okvir_k0001;

-- Vidi 010: pogledi i procedure pamte kodnu stranu veze.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Računi – zaglavlje. Iznosi su zbirovi stavki, upisuje ih procedura.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS racuni (
  id                  INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  godina              SMALLINT UNSIGNED  NOT NULL,
  vrsta_racuna        ENUM('VP','MP')    NOT NULL,
  broj                INT UNSIGNED       NOT NULL,       -- redni broj u godini, posebno VP i MP
  magacin_id          INT UNSIGNED       NOT NULL,
  partner_id          INT UNSIGNED       NULL,           -- kupac; NULL = krajnji kupac (samo MP)
  datum_racuna        DATE               NOT NULL,
  datum_valute        DATE               NOT NULL,
  nacin_placanja      ENUM('gotovina','kartica','cek','virman','vaucer','ostalo') NOT NULL,
  -- iznosi (KM)
  iznos_bez_rabata    DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- sa PDV-om, prije rabata
  iznos_rabata        DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- sa PDV-om
  osnovica            DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- bez PDV-a
  iznos_pdv           DECIMAL(15,2)      NOT NULL DEFAULT 0.00,
  za_placanje         DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- sa PDV-om (= fiskalni iznos)
  nabavna_vrijednost  DECIMAL(15,2)      NOT NULL DEFAULT 0.00, -- po prosječnoj nabavnoj
  -- storno
  status              ENUM('zakljucen','storniran') NOT NULL DEFAULT 'zakljucen',
  storno_za_id        INT UNSIGNED       NULL,  -- na STORNO dokumentu: koji račun stornira
  -- fiskalizacija (ESIR)
  fiskalni_status     ENUM('ceka','fiskalizovan','greska','bez_fiskalizacije') NOT NULL DEFAULT 'ceka',
  fiskalni_broj       VARCHAR(60)        NULL,           -- invoiceNumber
  fiskalni_brojac     VARCHAR(60)        NULL,           -- invoiceCounter
  fiskalno_vrijeme    DATETIME           NULL,           -- sdcDateTime (UTC)
  fiskalni_url        VARCHAR(500)       NULL,           -- verificationUrl
  fiskalna_greska     VARCHAR(500)       NULL,           -- zadnja greška
  fiskalni_pokusaja   SMALLINT UNSIGNED  NOT NULL DEFAULT 0,
  fiskalni_odgovor    JSON               NULL,           -- dio odgovora ESIR-a (bez slika)
  napomena            VARCHAR(500)       NULL,
  created_by          INT UNSIGNED       NULL,
  updated_by          INT UNSIGNED       NULL,
  created_at          DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_rac_vrsta_godina_broj (vrsta_racuna, godina, broj),
  UNIQUE KEY uq_rac_storno (storno_za_id),           -- račun se stornira samo jednom
  KEY ix_rac_partner (partner_id, datum_racuna),
  KEY ix_rac_datum (datum_racuna),
  KEY ix_rac_magacin (magacin_id),
  KEY ix_rac_fiskalni (fiskalni_status),
  KEY ix_rac_fiskalni_broj (fiskalni_broj),
  CONSTRAINT fk_rac_magacin FOREIGN KEY (magacin_id) REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_rac_partner FOREIGN KEY (partner_id) REFERENCES partneri (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_rac_storno  FOREIGN KEY (storno_za_id) REFERENCES racuni (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Stavke računa
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS racuni_stavke (
  id                INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  racun_id          INT UNSIGNED       NOT NULL,
  rb                SMALLINT UNSIGNED  NOT NULL,
  artikal_id        INT UNSIGNED       NOT NULL,
  vodi_zalihu       TINYINT(1)         NOT NULL DEFAULT 1,  -- 0 = usluga (ne skida se sa zalihe)
  kolicina          DECIMAL(15,3)      NOT NULL,            -- na stornu negativna
  cijena            DECIMAL(15,4)      NOT NULL,            -- VP: VPC bez PDV; MP: MPC sa PDV (prije rabata)
  rabat_procenat    DECIMAL(5,2)       NOT NULL DEFAULT 0.00,
  cijena_bez_pdv    DECIMAL(15,4)      NOT NULL,            -- poslije rabata
  cijena_sa_pdv     DECIMAL(15,4)      NOT NULL,            -- poslije rabata, na 2 decimale (fiskalna)
  pdv_stopa         DECIMAL(5,2)       NOT NULL,
  fiskalna_oznaka   CHAR(1)            NOT NULL,            -- iz poreske_stope (latinicom)
  osnovica          DECIMAL(15,2)      NOT NULL,
  iznos_pdv         DECIMAL(15,2)      NOT NULL,
  iznos             DECIMAL(15,2)      NOT NULL,            -- sa PDV-om
  nabavna_cijena    DECIMAL(15,4)      NOT NULL DEFAULT 0.0000, -- prosječna nabavna u trenutku prodaje
  PRIMARY KEY (id),
  UNIQUE KEY uq_rs_racun_rb (racun_id, rb),
  KEY ix_rs_artikal (artikal_id),
  CONSTRAINT fk_rs_racun   FOREIGN KEY (racun_id)   REFERENCES racuni (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_rs_artikal FOREIGN KEY (artikal_id) REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- magacin_promet (zamjenjuje verziju iz 010) – dodati računi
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

-- ---------------------------------------------------------------------
-- partneri_promet (zamjenjuje verziju iz 011) – dodati računi i naplata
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
  JOIN partneri p    ON p.id = kt.partner_id

UNION ALL

-- Izlazni račun kupcu (samo računi sa partnerom)
SELECT 'RAC',
       r.id,
       r.id,
       r.partner_id,
       r.datum_racuna,
       r.datum_valute,
       2,
       CONCAT(IF(r.storno_za_id IS NULL, 'Račun ', 'Storno računa '),
              r.vrsta_racuna, ' ', r.broj, '/', r.godina),
       CAST(COALESCE(r.fiskalni_broj, CONCAT(r.vrsta_racuna, ' ', r.broj, '/', r.godina)) AS CHAR(50)),
       r.za_placanje,
       CAST(0 AS DECIMAL(15,2)),
       IF(r.storno_za_id IS NULL, 0, 1),
       IF(r.status = 'storniran', 1, 0),
       r.created_at
  FROM racuni r
 WHERE r.partner_id IS NOT NULL

UNION ALL

-- Naplata odmah (sve osim virmana) – zatvara račun na kartici
SELECT 'NAPL',
       r.id,
       r.id,
       r.partner_id,
       r.datum_racuna,
       r.datum_racuna,
       3,
       CONCAT(IF(r.storno_za_id IS NULL, 'Naplata računa ', 'Storno naplate računa '),
              r.vrsta_racuna, ' ', r.broj, '/', r.godina, ' (', r.nacin_placanja, ')'),
       CAST(COALESCE(r.fiskalni_broj, CONCAT(r.vrsta_racuna, ' ', r.broj, '/', r.godina)) AS CHAR(50)),
       CAST(0 AS DECIMAL(15,2)),
       r.za_placanje,
       IF(r.storno_za_id IS NULL, 0, 1),
       IF(r.status = 'storniran', 1, 0),
       r.created_at
  FROM racuni r
 WHERE r.partner_id IS NOT NULL
   AND r.nacin_placanja <> 'virman';

DELIMITER $$

-- ---------------------------------------------------------------------
-- racuni_artikli
-- Aktivni artikli sa trenutnom zalihom u magacinu (za izbor na računu).
--   p_magacin_id – obavezno
--   p_pretraga   – šifra, naziv ili barkod (NULL = svi)
--   p_limit      – najviše redova (NULL = 500, najviše 2000)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_artikli $$
CREATE PROCEDURE racuni_artikli(
  IN p_magacin_id  INT UNSIGNED,
  IN p_pretraga    VARCHAR(100),
  IN p_limit       INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT a.id, a.sifra, a.barkod, a.naziv,
         a.vrsta_id, v.naziv AS vrsta, v.vodi_zalihu,
         jm.oznaka AS jedinica_mjere, jm.decimalna,
         ps.stopa AS stopa_pdv, ps.fiskalna_oznaka,
         a.nabavna_cijena, a.veleprodajna_cijena, a.maloprodajna_cijena,
         COALESCE(z.kolicina, 0) AS zaliha
    FROM artikli a
    JOIN vrste_artikala v  ON v.id  = a.vrsta_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
    JOIN poreske_stope  ps ON ps.id = a.poreska_stopa_id
    LEFT JOIN zalihe z     ON z.magacin_id = p_magacin_id AND z.artikal_id = a.id
   WHERE a.deleted_at IS NULL
     AND a.aktivan = 1
     AND (v_pretraga IS NULL
          OR a.sifra  LIKE CONCAT('%', v_pretraga, '%')
          OR a.naziv  LIKE CONCAT('%', v_pretraga, '%')
          OR a.barkod LIKE CONCAT('%', v_pretraga, '%'))
   ORDER BY a.naziv, a.sifra
   LIMIT v_limit;
END $$

-- ---------------------------------------------------------------------
-- racuni_unos
--
-- p_json:
-- {
--   "vrsta": "VP" | "MP",
--   "magacin_id": 1, "partner_id": 5 | null,
--   "datum_racuna": "2026-12-15", "datum_valute": "2026-12-30",
--   "nacin_placanja": "virman", "napomena": null,
--   "stavke": [
--     { "artikal_id": 10, "kolicina": "2.000", "cijena": "15.0000", "rabat": "0.00" }
--   ]
-- }
-- cijena: VP = VPC bez PDV-a, MP = MPC sa PDV-om (prije rabata).
-- Brojevi dolaze kao stringovi da se ne izgubi preciznost.
-- Vraća: id, vrsta_racuna, broj, godina, za_placanje.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_unos $$
CREATE PROCEDURE racuni_unos(
  IN p_json            JSON,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_id              INT UNSIGNED;
  DECLARE v_vrsta           VARCHAR(2);
  DECLARE v_magacin_id      INT UNSIGNED;
  DECLARE v_magacin_vrsta   VARCHAR(20);
  DECLARE v_partner_id      INT UNSIGNED;
  DECLARE v_datum           DATE;
  DECLARE v_valuta          DATE;
  DECLARE v_nacin           VARCHAR(20);
  DECLARE v_napomena        VARCHAR(500);
  DECLARE v_godina          SMALLINT UNSIGNED;
  DECLARE v_broj            INT UNSIGNED;
  DECLARE v_poruka          VARCHAR(255);

  DECLARE v_i  INT DEFAULT 0;
  DECLARE v_n  INT DEFAULT 0;
  DECLARE v_p  VARCHAR(60);

  DECLARE v_artikal_id      INT UNSIGNED;
  DECLARE v_naziv           VARCHAR(200);
  DECLARE v_vodi_zalihu     TINYINT;
  DECLARE v_kolicina        DECIMAL(15,3);
  DECLARE v_cijena          DECIMAL(15,4);
  DECLARE v_rabat           DECIMAL(5,2);
  DECLARE v_stopa           DECIMAL(5,2);
  DECLARE v_oznaka          CHAR(1);
  DECLARE v_art_nabavna     DECIMAL(15,4);
  DECLARE v_c_bez           DECIMAL(15,4);
  DECLARE v_c_sa            DECIMAL(15,2);
  DECLARE v_iznos           DECIMAL(15,2);
  DECLARE v_osnovica        DECIMAL(15,2);
  DECLARE v_stanje          DECIMAL(15,3);
  DECLARE v_nabavna         DECIMAL(15,4);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  -- -------------------------------------------------------------------
  -- 1. Zaglavlje
  -- -------------------------------------------------------------------
  IF p_json IS NULL OR JSON_TYPE(p_json) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravni podaci računa.';
  END IF;

  SET v_vrsta      = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.vrsta'));
  SET v_magacin_id = JSON_EXTRACT(p_json, '$.magacin_id');
  SET v_partner_id = IF(JSON_TYPE(JSON_EXTRACT(p_json, '$.partner_id')) = 'INTEGER',
                        JSON_EXTRACT(p_json, '$.partner_id'), NULL);
  SET v_datum      = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum_racuna'));
  SET v_valuta     = IF(JSON_TYPE(JSON_EXTRACT(p_json, '$.datum_valute')) = 'STRING',
                        JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum_valute')), NULL);
  SET v_nacin      = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.nacin_placanja'));
  SET v_napomena   = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.napomena'))), '');
  IF v_napomena = 'null' THEN SET v_napomena = NULL; END IF;

  IF v_vrsta IS NULL OR v_vrsta NOT IN ('VP','MP') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravna vrsta računa (VP ili MP).';
  END IF;

  IF v_nacin IS NULL OR v_nacin NOT IN ('gotovina','kartica','cek','virman','vaucer','ostalo') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravan način plaćanja.';
  END IF;

  IF v_datum IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum računa je obavezan.';
  END IF;

  SET v_valuta = COALESCE(v_valuta, v_datum);
  IF v_valuta < v_datum THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum valute ne može biti prije datuma računa.';
  END IF;

  SELECT vrsta INTO v_magacin_vrsta
    FROM magacini
   WHERE id = v_magacin_id AND aktivan = 1 AND deleted_at IS NULL;

  IF v_magacin_vrsta IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrani magacin ne postoji.';
  END IF;

  IF (v_vrsta = 'VP' AND v_magacin_vrsta <> 'veleprodaja')
     OR (v_vrsta = 'MP' AND v_magacin_vrsta <> 'maloprodaja') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VP račun ide iz veleprodajnog, a MP iz maloprodajnog magacina.';
  END IF;

  IF v_partner_id IS NULL AND v_vrsta = 'VP' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Na veleprodajnom računu kupac je obavezan.';
  END IF;

  IF v_partner_id IS NULL AND v_nacin = 'virman' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Plaćanje virmanom zahtijeva kupca.';
  END IF;

  IF v_partner_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM partneri WHERE id = v_partner_id AND deleted_at IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrani kupac ne postoji.';
  END IF;

  -- Krajnji kupac plaća odmah – valuta je datum računa
  IF v_partner_id IS NULL THEN SET v_valuta = v_datum; END IF;

  IF COALESCE(JSON_TYPE(JSON_EXTRACT(p_json, '$.stavke')), '') <> 'ARRAY'
     OR JSON_LENGTH(p_json, '$.stavke') = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Račun nema stavki.';
  END IF;

  START TRANSACTION;

  SET v_godina = YEAR(v_datum);

  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM racuni
   WHERE vrsta_racuna = v_vrsta AND godina = v_godina
     FOR UPDATE;

  INSERT INTO racuni (
    godina, vrsta_racuna, broj, magacin_id, partner_id,
    datum_racuna, datum_valute, nacin_placanja, napomena,
    created_by, updated_by
  ) VALUES (
    v_godina, v_vrsta, v_broj, v_magacin_id, v_partner_id,
    v_datum, v_valuta, v_nacin, v_napomena,
    p_korisnik_id, p_korisnik_id
  );

  SET v_id = LAST_INSERT_ID();

  -- -------------------------------------------------------------------
  -- 2. Stavke (provjera zalihe sa zaključavanjem reda zalihe)
  -- -------------------------------------------------------------------
  SET v_n = JSON_LENGTH(p_json, '$.stavke');
  SET v_i = 0;

  WHILE v_i < v_n DO
    SET v_p = CONCAT('$.stavke[', v_i, ']');

    SET v_artikal_id = JSON_EXTRACT(p_json, CONCAT(v_p, '.artikal_id'));
    SET v_kolicina   = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.kolicina')));
    SET v_cijena     = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.cijena')));
    SET v_rabat      = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.rabat'))), 0);

    SET v_stopa = NULL;
    SET v_vodi_zalihu = NULL;
    SELECT ps.stopa, ps.fiskalna_oznaka, v.vodi_zalihu, a.naziv, a.nabavna_cijena
      INTO v_stopa, v_oznaka, v_vodi_zalihu, v_naziv, v_art_nabavna
      FROM artikli a
      JOIN poreske_stope ps  ON ps.id = a.poreska_stopa_id
      JOIN vrste_artikala v  ON v.id  = a.vrsta_id
     WHERE a.id = v_artikal_id AND a.deleted_at IS NULL AND a.aktivan = 1;

    IF v_stopa IS NULL THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal ne postoji ili nije aktivan.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_kolicina IS NULL OR v_kolicina <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': količina mora biti veća od 0.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_cijena IS NULL OR v_cijena <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': cijena mora biti veća od 0.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_rabat < 0 OR v_rabat >= 100 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': rabat mora biti između 0 i 100%.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF EXISTS (SELECT 1 FROM racuni_stavke
                WHERE racun_id = v_id AND artikal_id = v_artikal_id) THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal je već na računu.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    -- Obračun (vidi zaglavlje fajla)
    IF v_vrsta = 'VP' THEN
      SET v_c_bez = ROUND(v_cijena * (100 - v_rabat) / 100, 4);
      SET v_c_sa  = ROUND(v_c_bez * (100 + v_stopa) / 100, 2);
    ELSE
      SET v_c_sa  = ROUND(v_cijena * (100 - v_rabat) / 100, 2);
      SET v_c_bez = ROUND(v_c_sa * 100 / (100 + v_stopa), 4);
    END IF;

    IF v_c_sa <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': cijena sa rabatom mora biti veća od 0.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    SET v_iznos    = ROUND(v_kolicina * v_c_sa, 2);
    SET v_osnovica = ROUND(v_iznos * 100 / (100 + v_stopa), 2);

    -- Zaliha i prosječna nabavna (red zalihe se zaključava do kraja transakcije)
    SET v_stanje  = 0;
    SET v_nabavna = NULL;
    IF v_vodi_zalihu = 1 THEN
      SELECT kolicina, prosjecna_nabavna INTO v_stanje, v_nabavna
        FROM zalihe
       WHERE magacin_id = v_magacin_id AND artikal_id = v_artikal_id
         FOR UPDATE;

      IF COALESCE(v_stanje, 0) < v_kolicina THEN
        SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60),
                              '" – nema dovoljno na stanju (stanje ',
                              TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM COALESCE(v_stanje, 0))), ').');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;
    END IF;

    INSERT INTO racuni_stavke (
      racun_id, rb, artikal_id, vodi_zalihu, kolicina, cijena, rabat_procenat,
      cijena_bez_pdv, cijena_sa_pdv, pdv_stopa, fiskalna_oznaka,
      osnovica, iznos_pdv, iznos, nabavna_cijena
    ) VALUES (
      v_id, v_i + 1, v_artikal_id, IF(v_vodi_zalihu = 1, 1, 0), v_kolicina, v_cijena, v_rabat,
      v_c_bez, v_c_sa, v_stopa, v_oznaka,
      v_osnovica, v_iznos - v_osnovica, v_iznos,
      COALESCE(v_nabavna, v_art_nabavna, 0)
    );

    SET v_i = v_i + 1;
  END WHILE;

  -- -------------------------------------------------------------------
  -- 3. Zalihe: roba izlazi iz magacina računa
  -- -------------------------------------------------------------------
  UPDATE zalihe z
    JOIN racuni_stavke rs ON rs.artikal_id = z.artikal_id
                         AND rs.racun_id = v_id AND rs.vodi_zalihu = 1
     SET z.kolicina = z.kolicina - rs.kolicina
   WHERE z.magacin_id = v_magacin_id;

  -- -------------------------------------------------------------------
  -- 4. Zbirovi u zaglavlju
  -- -------------------------------------------------------------------
  UPDATE racuni r
    JOIN (SELECT SUM(ROUND(kolicina *
                           IF(v_vrsta = 'VP', ROUND(cijena * (100 + pdv_stopa) / 100, 2),
                                              ROUND(cijena, 2)), 2)) AS bez_rabata,
                 SUM(osnovica)                               AS osnovica,
                 SUM(iznos_pdv)                              AS pdv,
                 SUM(iznos)                                  AS iznos,
                 SUM(ROUND(kolicina * nabavna_cijena, 2))    AS nabavna
            FROM racuni_stavke
           WHERE racun_id = v_id) s
     SET r.iznos_bez_rabata   = s.bez_rabata,
         r.iznos_rabata       = GREATEST(s.bez_rabata - s.iznos, 0),
         r.osnovica           = s.osnovica,
         r.iznos_pdv          = s.pdv,
         r.za_placanje        = s.iznos,
         r.nabavna_vrijednost = s.nabavna
   WHERE r.id = v_id;

  -- -------------------------------------------------------------------
  -- 5. Audit log
  -- -------------------------------------------------------------------
  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'racuni', v_id, 'INSERT',
         JSON_OBJECT(
           'vrsta_racuna', vrsta_racuna, 'broj', broj, 'godina', godina,
           'magacin_id', magacin_id, 'partner_id', partner_id,
           'datum_racuna', datum_racuna, 'datum_valute', datum_valute,
           'nacin_placanja', nacin_placanja,
           'osnovica', osnovica, 'iznos_pdv', iznos_pdv, 'za_placanje', za_placanje,
           'broj_stavki', (SELECT COUNT(*) FROM racuni_stavke WHERE racun_id = v_id)
         ),
         p_ip_adresa
    FROM racuni
   WHERE id = v_id;

  COMMIT;

  SELECT id, vrsta_racuna, broj, godina, za_placanje
    FROM racuni
   WHERE id = v_id;
END $$

-- ---------------------------------------------------------------------
-- racuni_pregled
-- Svi parametri su opcioni (NULL = bez filtera):
--   p_vrsta     – 'VP' ili 'MP'
--   p_datum_od / p_datum_do – po datumu računa
--   p_pretraga  – broj računa (npr. 12/2026), fiskalni broj ili kupac
--   p_fiskalni  – 'nefiskalizovani' = samo ceka/greska
--   p_limit     – najviše redova (NULL = 500)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_pregled $$
CREATE PROCEDURE racuni_pregled(
  IN p_vrsta      VARCHAR(2),
  IN p_datum_od   DATE,
  IN p_datum_do   DATE,
  IN p_pretraga   VARCHAR(100),
  IN p_fiskalni   VARCHAR(20),
  IN p_limit      INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT r.id, r.vrsta_racuna, r.broj, r.godina,
         r.datum_racuna, r.datum_valute, r.nacin_placanja,
         p.sifra AS kupac_sifra, p.naziv AS kupac,
         m.naziv AS magacin,
         r.osnovica, r.iznos_pdv, r.za_placanje, r.nabavna_vrijednost,
         r.status, r.storno_za_id,
         CONCAT(o.vrsta_racuna, ' ', o.broj, '/', o.godina) AS storno_za,
         r.fiskalni_status, r.fiskalni_broj, r.fiskalna_greska
    FROM racuni r
    JOIN magacini m      ON m.id = r.magacin_id
    LEFT JOIN partneri p ON p.id = r.partner_id
    LEFT JOIN racuni o   ON o.id = r.storno_za_id
   WHERE (p_vrsta IS NULL OR r.vrsta_racuna = p_vrsta)
     AND (p_datum_od IS NULL OR r.datum_racuna >= p_datum_od)
     AND (p_datum_do IS NULL OR r.datum_racuna <= p_datum_do)
     AND (p_fiskalni IS NULL
          OR (p_fiskalni = 'nefiskalizovani' AND r.fiskalni_status IN ('ceka','greska')))
     AND (v_pretraga IS NULL
          OR CONCAT(r.broj, '/', r.godina) LIKE CONCAT(v_pretraga, '%')
          OR r.fiskalni_broj LIKE CONCAT('%', v_pretraga, '%')
          OR p.naziv         LIKE CONCAT('%', v_pretraga, '%'))
   ORDER BY r.datum_racuna DESC, r.id DESC
   LIMIT v_limit;
END $$

-- ---------------------------------------------------------------------
-- racuni_detalji
-- Vraća 2 skupa: zaglavlje (sa kupcem, magacinom i fiskalnim podacima
-- originala ako je ovo storno) i stavke (sa podacima artikla za ESIR).
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_detalji $$
CREATE PROCEDURE racuni_detalji(IN p_id INT UNSIGNED)
BEGIN
  SELECT r.*,
         p.sifra AS kupac_sifra, p.naziv AS kupac, p.puni_naziv AS kupac_puni_naziv,
         p.jib AS kupac_jib, p.pdv_broj AS kupac_pdv_broj,
         p.adresa AS kupac_adresa, p.postanski_broj AS kupac_postanski_broj,
         p.mjesto AS kupac_mjesto,
         m.sifra AS magacin_sifra, m.naziv AS magacin,
         CONCAT(o.vrsta_racuna, ' ', o.broj, '/', o.godina) AS storno_za,
         o.fiskalni_broj   AS original_fiskalni_broj,
         o.fiskalni_status AS original_fiskalni_status,
         JSON_UNQUOTE(JSON_EXTRACT(o.fiskalni_odgovor, '$.sdcDateTime')) AS original_sdc_vrijeme,
         (SELECT CONCAT(s.vrsta_racuna, ' ', s.broj, '/', s.godina)
            FROM racuni s WHERE s.storno_za_id = r.id) AS storniran_sa
    FROM racuni r
    JOIN magacini m      ON m.id = r.magacin_id
    LEFT JOIN partneri p ON p.id = r.partner_id
    LEFT JOIN racuni o   ON o.id = r.storno_za_id
   WHERE r.id = p_id;

  SELECT rs.*, a.sifra AS artikal_sifra, a.barkod AS artikal_barkod, a.naziv AS artikal,
         jm.oznaka AS jedinica_mjere
    FROM racuni_stavke rs
    JOIN artikli a         ON a.id  = rs.artikal_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
   WHERE rs.racun_id = p_id
   ORDER BY rs.rb;
END $$

-- ---------------------------------------------------------------------
-- racuni_storno
-- Pravi storno dokument (iste vrste, novi broj, negativne količine i
-- iznosi, storno_za_id = original), vraća robu na stanje, original
-- dobija status 'storniran'. Ništa se ne briše.
-- Fiskalno: ako je original fiskalizovan, storno čeka refundaciju
-- (fiskalni_status 'ceka'); ako nije – ni original ni storno se više ne
-- fiskalizuju ('bez_fiskalizacije').
-- Vraća: id, vrsta_racuna, broj, godina, fiskalni_status storna.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_storno $$
CREATE PROCEDURE racuni_storno(
  IN p_id              INT UNSIGNED,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_storno_id   INT UNSIGNED;
  DECLARE v_vrsta       VARCHAR(2);
  DECLARE v_magacin_id  INT UNSIGNED;
  DECLARE v_status      VARCHAR(20);
  DECLARE v_fiskalni    VARCHAR(20);
  DECLARE v_storno_za   INT UNSIGNED;
  DECLARE v_oznaka      VARCHAR(30);
  DECLARE v_godina      SMALLINT UNSIGNED;
  DECLARE v_broj        INT UNSIGNED;
  DECLARE v_datum       DATE;
  DECLARE v_novi_fisk   VARCHAR(20);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT vrsta_racuna, magacin_id, status, fiskalni_status, storno_za_id,
         CONCAT(vrsta_racuna, ' ', broj, '/', godina)
    INTO v_vrsta, v_magacin_id, v_status, v_fiskalni, v_storno_za, v_oznaka
    FROM racuni
   WHERE id = p_id
     FOR UPDATE;

  IF v_vrsta IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Račun ne postoji.';
  END IF;
  IF v_storno_za IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Storno dokument se ne može stornirati.';
  END IF;
  IF v_status = 'storniran' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Račun je već storniran.';
  END IF;

  SET v_novi_fisk = IF(v_fiskalni = 'fiskalizovan', 'ceka', 'bez_fiskalizacije');
  SET v_datum  = UTC_DATE();
  SET v_godina = YEAR(v_datum);

  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM racuni
   WHERE vrsta_racuna = v_vrsta AND godina = v_godina
     FOR UPDATE;

  INSERT INTO racuni (
    godina, vrsta_racuna, broj, magacin_id, partner_id,
    datum_racuna, datum_valute, nacin_placanja,
    iznos_bez_rabata, iznos_rabata, osnovica, iznos_pdv, za_placanje, nabavna_vrijednost,
    status, storno_za_id, fiskalni_status, napomena, created_by, updated_by
  )
  SELECT v_godina, vrsta_racuna, v_broj, magacin_id, partner_id,
         v_datum, v_datum, nacin_placanja,
         -iznos_bez_rabata, -iznos_rabata, -osnovica, -iznos_pdv, -za_placanje, -nabavna_vrijednost,
         'zakljucen', id, v_novi_fisk, CONCAT('Storno računa ', v_oznaka),
         p_korisnik_id, p_korisnik_id
    FROM racuni
   WHERE id = p_id;

  SET v_storno_id = LAST_INSERT_ID();

  INSERT INTO racuni_stavke (
    racun_id, rb, artikal_id, vodi_zalihu, kolicina, cijena, rabat_procenat,
    cijena_bez_pdv, cijena_sa_pdv, pdv_stopa, fiskalna_oznaka,
    osnovica, iznos_pdv, iznos, nabavna_cijena
  )
  SELECT v_storno_id, rb, artikal_id, vodi_zalihu, -kolicina, cijena, rabat_procenat,
         cijena_bez_pdv, cijena_sa_pdv, pdv_stopa, fiskalna_oznaka,
         -osnovica, -iznos_pdv, -iznos, nabavna_cijena
    FROM racuni_stavke
   WHERE racun_id = p_id
   ORDER BY rb;

  -- Roba se vraća na stanje po nabavnoj cijeni sa računa.
  -- Prvo prosječna nabavna (dok je kolicina još stara), pa kolicina.
  INSERT INTO zalihe (magacin_id, artikal_id, kolicina, prosjecna_nabavna)
  SELECT v_magacin_id, artikal_id, kolicina, nabavna_cijena
    FROM racuni_stavke
   WHERE racun_id = p_id AND vodi_zalihu = 1
  ON DUPLICATE KEY UPDATE
    prosjecna_nabavna = CASE
      WHEN zalihe.kolicina <= 0 THEN VALUES(prosjecna_nabavna)
      ELSE ROUND((zalihe.kolicina * zalihe.prosjecna_nabavna
                  + VALUES(kolicina) * VALUES(prosjecna_nabavna))
                 / (zalihe.kolicina + VALUES(kolicina)), 4)
    END,
    kolicina = zalihe.kolicina + VALUES(kolicina);

  UPDATE racuni
     SET status = 'storniran',
         fiskalni_status = IF(fiskalni_status = 'fiskalizovan', fiskalni_status, 'bez_fiskalizacije'),
         updated_by = p_korisnik_id
   WHERE id = p_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'racuni', p_id, 'UPDATE',
          JSON_OBJECT('status', 'zakljucen', 'fiskalni_status', v_fiskalni),
          JSON_OBJECT('status', 'storniran', 'storno_id', v_storno_id,
                      'storno', CONCAT(v_vrsta, ' ', v_broj, '/', v_godina)),
          p_ip_adresa);

  COMMIT;

  SELECT v_storno_id AS id, v_vrsta AS vrsta_racuna, v_broj AS broj, v_godina AS godina,
         v_novi_fisk AS fiskalni_status;
END $$

-- ---------------------------------------------------------------------
-- racuni_fiskalizacija_upis
-- Upis rezultata slanja na ESIR.
--   p_uspjesno = 1: fiskalni broj, brojač, vrijeme (UTC), URL i dio
--                   odgovora; status 'fiskalizovan'
--   p_uspjesno = 0: poruka greške; status 'greska' (može se ponoviti)
-- Fiskalizovan račun se ne može ponovo upisati.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_fiskalizacija_upis $$
CREATE PROCEDURE racuni_fiskalizacija_upis(
  IN p_id              INT UNSIGNED,
  IN p_uspjesno        TINYINT,
  IN p_broj            VARCHAR(60),
  IN p_brojac          VARCHAR(60),
  IN p_vrijeme         DATETIME,
  IN p_url             VARCHAR(500),
  IN p_odgovor         JSON,
  IN p_greska          VARCHAR(500),
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_fiskalni  VARCHAR(20);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT fiskalni_status INTO v_fiskalni
    FROM racuni
   WHERE id = p_id
     FOR UPDATE;

  IF v_fiskalni IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Račun ne postoji.';
  END IF;
  IF v_fiskalni = 'fiskalizovan' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Račun je već fiskalizovan.';
  END IF;
  IF v_fiskalni = 'bez_fiskalizacije' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ovaj račun se ne fiskalizuje.';
  END IF;

  IF p_uspjesno = 1 THEN
    IF NULLIF(TRIM(p_broj), '') IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Nedostaje fiskalni broj.';
    END IF;

    UPDATE racuni
       SET fiskalni_status   = 'fiskalizovan',
           fiskalni_broj     = TRIM(p_broj),
           fiskalni_brojac   = p_brojac,
           fiskalno_vrijeme  = p_vrijeme,
           fiskalni_url      = p_url,
           fiskalni_odgovor  = p_odgovor,
           fiskalna_greska   = NULL,
           fiskalni_pokusaja = fiskalni_pokusaja + 1,
           updated_by        = p_korisnik_id
     WHERE id = p_id;
  ELSE
    UPDATE racuni
       SET fiskalni_status   = 'greska',
           fiskalna_greska   = LEFT(COALESCE(p_greska, 'Nepoznata greška'), 500),
           fiskalni_pokusaja = fiskalni_pokusaja + 1,
           updated_by        = p_korisnik_id
     WHERE id = p_id;
  END IF;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'racuni', p_id, 'UPDATE',
          JSON_OBJECT('fiskalni_status', v_fiskalni),
          IF(p_uspjesno = 1,
             JSON_OBJECT('fiskalni_status', 'fiskalizovan', 'fiskalni_broj', p_broj,
                         'fiskalni_brojac', p_brojac),
             JSON_OBJECT('fiskalni_status', 'greska', 'greska', LEFT(p_greska, 500))),
          p_ip_adresa);

  COMMIT;

  SELECT id, fiskalni_status, fiskalni_broj, fiskalna_greska
    FROM racuni
   WHERE id = p_id;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (12, 'racuni');
