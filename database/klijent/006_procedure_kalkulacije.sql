-- =====================================================================
-- OKVIR – baza klijenta, migracija 006: procedure za kalkulacije
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 005_kalkulacije.sql i 008_vrste_artikala.sql (kalkulacije_unos
-- čita vrste_artikala; fajl sadrži samo procedure, smije se ponovo pokretati).
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- (EXECUTE pravo za okvir_app je već dato u 002.)
--
-- Procedure:
--   kalkulacije_sifarnici  – magacini, vrste troškova, standardna stopa PDV
--   kalkulacije_unos       – upis cijele kalkulacije (JSON) u jednoj transakciji
--   kalkulacije_pregled    – lista zaglavlja sa filterima
--   kalkulacije_detalji    – zaglavlje + stavke + zavisni troškovi
--   kalkulacije_storno     – storno dokument, vraća zalihe i cijene
--
-- Sve iznose računa procedura iz osnovnih podataka (količina, cijena,
-- rabat, troškovi). Frontend računa isto samo za prikaz.
-- =====================================================================

USE okvir_k0001;

DELIMITER $$

-- ---------------------------------------------------------------------
-- kalkulacije_sifarnici
-- Vraća 3 skupa: magacini, vrste troškova, standardna stopa PDV-a.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kalkulacije_sifarnici $$
CREATE PROCEDURE kalkulacije_sifarnici()
BEGIN
  SELECT id, sifra, naziv, vrsta
    FROM magacini
   WHERE aktivan = 1 AND deleted_at IS NULL
   ORDER BY sifra;

  SELECT id, naziv
    FROM vrste_troskova
   WHERE aktivna = 1
   ORDER BY naziv;

  SELECT COALESCE(MAX(stopa), 0) AS stopa
    FROM poreske_stope
   WHERE aktivna = 1;
END $$

-- ---------------------------------------------------------------------
-- kalkulacije_unos
--
-- p_json:
-- {
--   "vrsta": "VP" | "MP",
--   "magacin_id": 1, "dobavljac_id": 5,
--   "broj_fakture": "123/26",
--   "datum_fakture": "2026-12-07", "datum_kalkulacije": "2026-12-07",
--   "datum_valute": "2026-12-22",
--   "ino_dobavljac": 0, "u_sistemu_pdv": 1, "napomena": null,
--   "stavke": [
--     { "artikal_id": 10, "kolicina": "5.000", "cijena": "12.5000",
--       "rabat": "0.00", "akcijski_rabat": "0.00",
--       "vpc": "15.0000", "mpc": "0.0000" }
--   ],
--   "troskovi": [
--     { "partner_id": 7, "broj_racuna": "44/26", "datum_racuna": "2026-12-07",
--       "tip_dokumenta_kuf": "01",
--       "stavke": [
--         { "vrsta_troska_id": 1, "artikal_id": null, "napomena": null,
--           "obracun_pdv": "domaci", "samo_pdv": 0,
--           "iznos": "20.00", "iznos_pdv": "3.40" }
--       ] }
--   ]
-- }
-- Brojevi dolaze kao stringovi da se ne izgubi preciznost.
--
-- Raspodjela zavisnih troškova (bez PDV-a):
--   * stavka troška sa artikal_id  -> cijeli iznos na taj artikal
--   * stavka troška bez artikal_id -> na sve stavke srazmjerno fakturnoj
--     vrijednosti (ako je ukupna vrijednost 0 – srazmjerno količini)
--
-- Isti artikal se ne može pojaviti dva puta na jednoj kalkulaciji.
-- Vraća: id, vrsta_kalkulacije, broj, godina.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kalkulacije_unos $$
CREATE PROCEDURE kalkulacije_unos(
  IN p_json            JSON,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  -- zaglavlje
  DECLARE v_id              INT UNSIGNED;
  DECLARE v_vrsta           VARCHAR(2);
  DECLARE v_magacin_id      INT UNSIGNED;
  DECLARE v_magacin_vrsta   VARCHAR(20);
  DECLARE v_dobavljac_id    INT UNSIGNED;
  DECLARE v_broj_fakture    VARCHAR(50);
  DECLARE v_datum_fakture   DATE;
  DECLARE v_datum_kalk      DATE;
  DECLARE v_datum_valute    DATE;
  DECLARE v_ino             TINYINT;
  DECLARE v_u_pdv           TINYINT;
  DECLARE v_napomena        VARCHAR(500);
  DECLARE v_godina          SMALLINT UNSIGNED;
  DECLARE v_broj            INT UNSIGNED;
  DECLARE v_postoji         INT UNSIGNED;
  DECLARE v_poruka          VARCHAR(255);

  -- petlje
  DECLARE v_i  INT DEFAULT 0;
  DECLARE v_j  INT DEFAULT 0;
  DECLARE v_n  INT DEFAULT 0;
  DECLARE v_m  INT DEFAULT 0;
  DECLARE v_p  VARCHAR(60);

  -- stavka robe
  DECLARE v_artikal_id      INT UNSIGNED;
  DECLARE v_vodi_zalihu     TINYINT;
  DECLARE v_kolicina        DECIMAL(15,3);
  DECLARE v_cijena          DECIMAL(15,4);
  DECLARE v_rabat           DECIMAL(5,2);
  DECLARE v_akc_rabat       DECIMAL(5,2);
  DECLARE v_vpc             DECIMAL(15,4);
  DECLARE v_mpc             DECIMAL(15,4);
  DECLARE v_stopa           DECIMAL(5,2);

  -- račun i stavka troška
  DECLARE v_trosak_id       INT UNSIGNED;
  DECLARE v_partner_id      INT UNSIGNED;
  DECLARE v_broj_racuna     VARCHAR(50);
  DECLARE v_datum_racuna    DATE;
  DECLARE v_tip_kuf         CHAR(2);
  DECLARE v_vrsta_troska_id INT UNSIGNED;
  DECLARE v_t_artikal_id    INT UNSIGNED;
  DECLARE v_t_napomena      VARCHAR(255);
  DECLARE v_obracun         VARCHAR(10);
  DECLARE v_samo_pdv        TINYINT;
  DECLARE v_iznos           DECIMAL(15,2);
  DECLARE v_iznos_pdv       DECIMAL(15,2);

  -- raspodjela troškova
  DECLARE v_opsti           DECIMAL(15,2);
  DECLARE v_zt_ukupno       DECIMAL(15,2);
  DECLARE v_uk_vrijednost   DECIMAL(15,2);
  DECLARE v_uk_kolicina     DECIMAL(15,3);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  -- -------------------------------------------------------------------
  -- 1. Zaglavlje
  -- -------------------------------------------------------------------
  IF p_json IS NULL OR JSON_TYPE(p_json) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravni podaci kalkulacije.';
  END IF;

  SET v_vrsta         = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.vrsta'));
  SET v_magacin_id    = JSON_EXTRACT(p_json, '$.magacin_id');
  SET v_dobavljac_id  = JSON_EXTRACT(p_json, '$.dobavljac_id');
  SET v_broj_fakture  = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.broj_fakture'))), '');
  SET v_datum_fakture = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum_fakture'));
  SET v_datum_kalk    = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum_kalkulacije'));
  SET v_datum_valute  = JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.datum_valute'));
  SET v_napomena      = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, '$.napomena'))), '');
  IF v_napomena = 'null' THEN SET v_napomena = NULL; END IF;

  IF v_vrsta NOT IN ('VP','MP') OR v_vrsta IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neispravna vrsta kalkulacije (VP ili MP).';
  END IF;

  IF v_broj_fakture IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Broj fakture dobavljača je obavezan.';
  END IF;

  IF v_datum_fakture IS NULL OR v_datum_kalk IS NULL OR v_datum_valute IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum fakture, kalkulacije i valute su obavezni.';
  END IF;

  IF v_datum_valute < v_datum_fakture THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Datum valute ne može biti prije datuma fakture.';
  END IF;

  SELECT vrsta INTO v_magacin_vrsta
    FROM magacini
   WHERE id = v_magacin_id AND aktivan = 1 AND deleted_at IS NULL;

  IF v_magacin_vrsta IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrani magacin ne postoji.';
  END IF;

  IF (v_vrsta = 'VP' AND v_magacin_vrsta <> 'veleprodaja')
     OR (v_vrsta = 'MP' AND v_magacin_vrsta <> 'maloprodaja') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VP kalkulacija ide u veleprodajni, a MP u maloprodajni magacin.';
  END IF;

  -- Dobavljač može biti bilo koji partner (i onaj upisan kao kupac).
  -- Ino i "u sistemu PDV-a" se ne biraju u formi nego dolaze iz partnera:
  -- ino = država nije BiH; u sistemu PDV-a = partner ima PDV broj (pdv_obveznik).
  SET v_ino = NULL;
  SELECT IF(COALESCE(drzava, 'BA') <> 'BA', 1, 0), IF(pdv_obveznik = 1, 1, 0)
    INTO v_ino, v_u_pdv
    FROM partneri
   WHERE id = v_dobavljac_id AND deleted_at IS NULL;

  IF v_ino IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrani dobavljač ne postoji.';
  END IF;

  IF COALESCE(JSON_TYPE(JSON_EXTRACT(p_json, '$.stavke')), '') <> 'ARRAY'
     OR JSON_LENGTH(p_json, '$.stavke') = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kalkulacija nema stavki.';
  END IF;

  -- Ista faktura istog dobavljača ne može se unijeti dva puta
  SELECT MAX(broj) INTO v_postoji
    FROM kalkulacije
   WHERE dobavljac_id = v_dobavljac_id
     AND broj_fakture = v_broj_fakture
     AND status = 'zakljucena'
     AND storno_za_id IS NULL;

  IF v_postoji IS NOT NULL THEN
    SET v_poruka = CONCAT('Faktura ', v_broj_fakture, ' ovog dobavljača je već unesena.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  START TRANSACTION;

  -- Redni broj u godini, posebno za VP i MP
  SET v_godina = YEAR(v_datum_kalk);

  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM kalkulacije
   WHERE vrsta_kalkulacije = v_vrsta AND godina = v_godina
     FOR UPDATE;

  INSERT INTO kalkulacije (
    godina, vrsta_kalkulacije, broj, magacin_id, dobavljac_id, vrsta,
    broj_fakture, datum_fakture, datum_kalkulacije, datum_valute,
    ino_dobavljac, u_sistemu_pdv, napomena, created_by, updated_by
  ) VALUES (
    v_godina, v_vrsta, v_broj, v_magacin_id, v_dobavljac_id, 'roba',
    v_broj_fakture, v_datum_fakture, v_datum_kalk, v_datum_valute,
    IF(v_ino = 1, 1, 0), IF(v_u_pdv = 1, 1, 0), v_napomena, p_korisnik_id, p_korisnik_id
  );

  SET v_id = LAST_INSERT_ID();

  -- -------------------------------------------------------------------
  -- 2. Stavke robe
  -- -------------------------------------------------------------------
  SET v_n = JSON_LENGTH(p_json, '$.stavke');
  SET v_i = 0;

  WHILE v_i < v_n DO
    SET v_p = CONCAT('$.stavke[', v_i, ']');

    SET v_artikal_id = JSON_EXTRACT(p_json, CONCAT(v_p, '.artikal_id'));
    SET v_kolicina   = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.kolicina')));
    SET v_cijena     = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.cijena')));
    SET v_rabat      = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.rabat'))), 0);
    SET v_akc_rabat  = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.akcijski_rabat'))), 0);
    SET v_vpc        = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.vpc'))), 0);
    SET v_mpc        = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.mpc'))), 0);
    SET v_stopa      = NULL;

    SET v_stopa = NULL;
    SET v_vodi_zalihu = NULL;
    -- vrste_artikala dolazi iz migracije 008
    SELECT ps.stopa, v.vodi_zalihu INTO v_stopa, v_vodi_zalihu
      FROM artikli a
      JOIN poreske_stope ps ON ps.id = a.poreska_stopa_id
      JOIN vrste_artikala v ON v.id = a.vrsta_id
     WHERE a.id = v_artikal_id AND a.deleted_at IS NULL;

    IF v_stopa IS NULL THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal ne postoji.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_vodi_zalihu = 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': usluga ne ide na kalkulaciju (nema zalihe).');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_kolicina IS NULL OR v_kolicina <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': količina mora biti veća od 0.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_cijena IS NULL OR v_cijena < 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': neispravna fakturna cijena.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_rabat < 0 OR v_rabat > 100 OR v_akc_rabat < 0 OR v_akc_rabat > 100 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': rabat mora biti između 0 i 100%.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_vrsta = 'VP' AND v_vpc <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': unesite VPC.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_vrsta = 'MP' AND v_mpc <= 0 THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': unesite MPC.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF EXISTS (SELECT 1 FROM kalkulacije_stavke
                WHERE kalkulacija_id = v_id AND artikal_id = v_artikal_id) THEN
      SET v_poruka = CONCAT('Stavka ', v_i + 1, ': artikal je već na kalkulaciji.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    INSERT INTO kalkulacije_stavke (
      kalkulacija_id, rb, artikal_id, kolicina, cijena,
      rabat_procenat, akcijski_rabat_procenat, fakturna_cijena,
      troskovi_po_jedinici, nabavna_cijena, pdv_stopa, vpc, mpc
    ) VALUES (
      v_id, v_i + 1, v_artikal_id, v_kolicina, v_cijena,
      v_rabat, v_akc_rabat,
      ROUND(v_cijena * (100 - v_rabat) / 100 * (100 - v_akc_rabat) / 100, 4),
      0, 0, v_stopa,
      IF(v_vrsta = 'VP', v_vpc, 0),
      IF(v_vrsta = 'MP', v_mpc, 0)
    );

    SET v_i = v_i + 1;
  END WHILE;

  -- -------------------------------------------------------------------
  -- 3. Računi zavisnih troškova
  -- -------------------------------------------------------------------
  SET v_n = COALESCE(JSON_LENGTH(p_json, '$.troskovi'), 0);
  SET v_i = 0;

  WHILE v_i < v_n DO
    SET v_p = CONCAT('$.troskovi[', v_i, ']');

    SET v_partner_id   = JSON_EXTRACT(p_json, CONCAT(v_p, '.partner_id'));
    SET v_broj_racuna  = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.broj_racuna')))), '');
    SET v_datum_racuna = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.datum_racuna')));
    SET v_tip_kuf      = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.tip_dokumenta_kuf'))), '01');

    IF NOT EXISTS (SELECT 1 FROM partneri WHERE id = v_partner_id AND deleted_at IS NULL) THEN
      SET v_poruka = CONCAT('Trošak ', v_i + 1, ': partner ne postoji.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    IF v_broj_racuna IS NULL OR v_datum_racuna IS NULL THEN
      SET v_poruka = CONCAT('Trošak ', v_i + 1, ': broj i datum računa su obavezni.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    SET v_m = COALESCE(JSON_LENGTH(p_json, CONCAT(v_p, '.stavke')), 0);
    IF v_m = 0 THEN
      SET v_poruka = CONCAT('Trošak ', v_i + 1, ': račun nema stavki.');
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
    END IF;

    INSERT INTO kalkulacije_troskovi (
      kalkulacija_id, partner_id, broj_racuna, datum_racuna, tip_dokumenta_kuf
    ) VALUES (
      v_id, v_partner_id, v_broj_racuna, v_datum_racuna, v_tip_kuf
    );
    SET v_trosak_id = LAST_INSERT_ID();

    SET v_j = 0;
    WHILE v_j < v_m DO
      SET v_p = CONCAT('$.troskovi[', v_i, '].stavke[', v_j, ']');

      SET v_vrsta_troska_id = JSON_EXTRACT(p_json, CONCAT(v_p, '.vrsta_troska_id'));
      -- artikal_id je broj ili null (null = trošak se dijeli na sve stavke)
      SET v_t_artikal_id    = IF(JSON_TYPE(JSON_EXTRACT(p_json, CONCAT(v_p, '.artikal_id'))) = 'INTEGER',
                                 JSON_EXTRACT(p_json, CONCAT(v_p, '.artikal_id')), NULL);
      SET v_t_napomena      = NULLIF(TRIM(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.napomena')))), '');
      IF v_t_napomena = 'null' THEN SET v_t_napomena = NULL; END IF;
      SET v_obracun         = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.obracun_pdv'))), 'domaci');
      SET v_samo_pdv        = COALESCE(JSON_EXTRACT(p_json, CONCAT(v_p, '.samo_pdv')), 0);
      SET v_iznos           = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.iznos'))), 0);
      SET v_iznos_pdv       = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.iznos_pdv'))), 0);

      IF NOT EXISTS (SELECT 1 FROM vrste_troskova WHERE id = v_vrsta_troska_id) THEN
        SET v_poruka = CONCAT('Trošak ', v_i + 1, ', stavka ', v_j + 1, ': izaberite vrstu troška.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;

      IF v_obracun NOT IN ('bez','domaci','ino') THEN
        SET v_poruka = CONCAT('Trošak ', v_i + 1, ', stavka ', v_j + 1, ': neispravan obračun PDV-a.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;

      IF v_obracun = 'bez' THEN SET v_iznos_pdv = 0; END IF;

      IF v_iznos < 0 OR v_iznos_pdv < 0 THEN
        SET v_poruka = CONCAT('Trošak ', v_i + 1, ', stavka ', v_j + 1, ': iznos ne može biti negativan.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;

      -- UIO: plaća se samo PDV (iznos 0), samo kod domaćeg obračuna
      IF v_samo_pdv = 1 AND (v_obracun <> 'domaci' OR v_iznos <> 0 OR v_iznos_pdv <= 0) THEN
        SET v_poruka = CONCAT('Trošak ', v_i + 1, ', stavka ', v_j + 1, ': kod "samo PDV" iznos je 0, a PDV veći od 0.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;

      IF v_samo_pdv = 0 AND v_iznos <= 0 THEN
        SET v_poruka = CONCAT('Trošak ', v_i + 1, ', stavka ', v_j + 1, ': unesite iznos troška.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;

      IF v_t_artikal_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM kalkulacije_stavke
                          WHERE kalkulacija_id = v_id AND artikal_id = v_t_artikal_id) THEN
        SET v_poruka = CONCAT('Trošak ', v_i + 1, ', stavka ', v_j + 1, ': vezani artikal nije na kalkulaciji.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;

      INSERT INTO kalkulacije_troskovi_stavke (
        trosak_id, vrsta_troska_id, artikal_id, napomena,
        obracun_pdv, samo_pdv, iznos, iznos_pdv, za_placanje
      ) VALUES (
        v_trosak_id, v_vrsta_troska_id, v_t_artikal_id, v_t_napomena,
        v_obracun, IF(v_samo_pdv = 1, 1, 0), v_iznos, v_iznos_pdv,
        -- ino PDV se ne plaća partneru (obračunava se na uvozu)
        v_iznos + IF(v_obracun = 'ino', 0, v_iznos_pdv)
      );

      SET v_j = v_j + 1;
    END WHILE;

    UPDATE kalkulacije_troskovi kt
      JOIN (SELECT SUM(iznos) AS iznos, SUM(iznos_pdv) AS pdv, SUM(za_placanje) AS za_placanje
              FROM kalkulacije_troskovi_stavke
             WHERE trosak_id = v_trosak_id) s
       SET kt.iznos = s.iznos, kt.iznos_pdv = s.pdv, kt.za_placanje = s.za_placanje
     WHERE kt.id = v_trosak_id;

    SET v_i = v_i + 1;
  END WHILE;

  -- -------------------------------------------------------------------
  -- 4. Raspodjela troškova i nabavna cijena
  -- -------------------------------------------------------------------
  SELECT COALESCE(SUM(kts.iznos), 0),
         COALESCE(SUM(IF(kts.artikal_id IS NULL, kts.iznos, 0)), 0)
    INTO v_zt_ukupno, v_opsti
    FROM kalkulacije_troskovi_stavke kts
    JOIN kalkulacije_troskovi kt ON kt.id = kts.trosak_id
   WHERE kt.kalkulacija_id = v_id;

  SELECT SUM(ROUND(kolicina * fakturna_cijena, 2)), SUM(kolicina)
    INTO v_uk_vrijednost, v_uk_kolicina
    FROM kalkulacije_stavke
   WHERE kalkulacija_id = v_id;

  UPDATE kalkulacije_stavke ks
    LEFT JOIN (SELECT kts.artikal_id, SUM(kts.iznos) AS iznos
                 FROM kalkulacije_troskovi_stavke kts
                 JOIN kalkulacije_troskovi kt ON kt.id = kts.trosak_id
                WHERE kt.kalkulacija_id = v_id AND kts.artikal_id IS NOT NULL
                GROUP BY kts.artikal_id) vez ON vez.artikal_id = ks.artikal_id
     SET ks.troskovi_po_jedinici = ROUND(
           ( COALESCE(vez.iznos, 0)
             + CASE
                 WHEN v_opsti = 0 THEN 0
                 WHEN v_uk_vrijednost > 0
                   THEN v_opsti * ROUND(ks.kolicina * ks.fakturna_cijena, 2) / v_uk_vrijednost
                 ELSE v_opsti * ks.kolicina / v_uk_kolicina
               END
           ) / ks.kolicina, 4)
   WHERE ks.kalkulacija_id = v_id;

  UPDATE kalkulacije_stavke
     SET nabavna_cijena = fakturna_cijena + troskovi_po_jedinici
   WHERE kalkulacija_id = v_id;

  -- -------------------------------------------------------------------
  -- 5. Stanje prije kalkulacije (za storno), zatim zalihe i cijene
  -- -------------------------------------------------------------------
  UPDATE kalkulacije_stavke ks
    JOIN artikli a ON a.id = ks.artikal_id
    LEFT JOIN zalihe z ON z.magacin_id = v_magacin_id AND z.artikal_id = ks.artikal_id
     SET ks.prethodna_kolicina = COALESCE(z.kolicina, 0),
         ks.prethodna_nabavna  = COALESCE(z.prosjecna_nabavna, 0),
         ks.prethodna_vpc      = a.veleprodajna_cijena,
         ks.prethodna_mpc      = a.maloprodajna_cijena
   WHERE ks.kalkulacija_id = v_id;

  -- Ponderisana nabavna: (staro stanje × stara cijena + ulaz × nova) / ukupno.
  -- Ako je stanje bilo 0 ili minus – nova nabavna cijena.
  -- (prosjecna_nabavna se računa prije kolicina – redoslijed je bitan)
  INSERT INTO zalihe (magacin_id, artikal_id, kolicina, prosjecna_nabavna)
  SELECT v_magacin_id, artikal_id, kolicina, nabavna_cijena
    FROM kalkulacije_stavke
   WHERE kalkulacija_id = v_id
  ON DUPLICATE KEY UPDATE
    prosjecna_nabavna = CASE
      WHEN zalihe.kolicina <= 0 THEN VALUES(prosjecna_nabavna)
      ELSE ROUND((zalihe.kolicina * zalihe.prosjecna_nabavna
                  + VALUES(kolicina) * VALUES(prosjecna_nabavna))
                 / (zalihe.kolicina + VALUES(kolicina)), 4)
    END,
    kolicina = zalihe.kolicina + VALUES(kolicina);

  -- Cijene u artiklu: zadnja nabavna + nova VPC (VP) ili MPC (MP)
  UPDATE artikli a
    JOIN kalkulacije_stavke ks ON ks.artikal_id = a.id AND ks.kalkulacija_id = v_id
     SET a.nabavna_cijena      = ks.nabavna_cijena,
         a.veleprodajna_cijena = IF(v_vrsta = 'VP', ks.vpc, a.veleprodajna_cijena),
         a.maloprodajna_cijena = IF(v_vrsta = 'MP', ks.mpc, a.maloprodajna_cijena),
         a.updated_by          = p_korisnik_id;

  -- -------------------------------------------------------------------
  -- 6. Zbirovi u zaglavlju
  -- -------------------------------------------------------------------
  UPDATE kalkulacije k
    JOIN (SELECT SUM(ROUND(kolicina * cijena, 2))                           AS bez_rabata,
                 SUM(ROUND(kolicina * fakturna_cijena, 2))                  AS fakturna,
                 SUM(ROUND(kolicina * fakturna_cijena * pdv_stopa / 100, 2)) AS pdv,
                 SUM(ROUND(kolicina * vpc, 2))                              AS vp,
                 SUM(ROUND(kolicina * mpc, 2))                              AS mp
            FROM kalkulacije_stavke
           WHERE kalkulacija_id = v_id) s
     SET k.iznos_bez_rabata    = s.bez_rabata,
         k.iznos_rabata        = s.bez_rabata - s.fakturna,
         k.fakturna_vrijednost = s.fakturna,
         -- PDV se duguje samo domaćem dobavljaču u sistemu PDV-a
         k.iznos_pdv           = IF(v_u_pdv = 1 AND v_ino = 0, s.pdv, 0),
         k.za_placanje         = s.fakturna + IF(v_u_pdv = 1 AND v_ino = 0, s.pdv, 0),
         k.zavisni_troskovi    = v_zt_ukupno,
         k.nabavna_vrijednost  = s.fakturna + v_zt_ukupno,
         k.vp_vrijednost       = IF(v_vrsta = 'VP', s.vp, 0),
         k.mp_vrijednost       = IF(v_vrsta = 'MP', s.mp, 0)
   WHERE k.id = v_id;

  -- -------------------------------------------------------------------
  -- 7. Audit log
  -- -------------------------------------------------------------------
  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  SELECT p_korisnik_id, p_korisnicko_ime, 'kalkulacije', v_id, 'INSERT',
         JSON_OBJECT(
           'vrsta_kalkulacije', vrsta_kalkulacije, 'broj', broj, 'godina', godina,
           'magacin_id', magacin_id, 'dobavljac_id', dobavljac_id,
           'broj_fakture', broj_fakture, 'datum_fakture', datum_fakture,
           'datum_kalkulacije', datum_kalkulacije, 'datum_valute', datum_valute,
           'fakturna_vrijednost', fakturna_vrijednost, 'iznos_pdv', iznos_pdv,
           'za_placanje', za_placanje, 'zavisni_troskovi', zavisni_troskovi,
           'nabavna_vrijednost', nabavna_vrijednost,
           'vp_vrijednost', vp_vrijednost, 'mp_vrijednost', mp_vrijednost,
           'broj_stavki', (SELECT COUNT(*) FROM kalkulacije_stavke WHERE kalkulacija_id = v_id)
         ),
         p_ip_adresa
    FROM kalkulacije
   WHERE id = v_id;

  COMMIT;

  SELECT v_id AS id, v_vrsta AS vrsta_kalkulacije, v_broj AS broj, v_godina AS godina;
END $$

-- ---------------------------------------------------------------------
-- kalkulacije_pregled
-- Svi parametri su opcioni (NULL = bez filtera):
--   p_vrsta     – 'VP' ili 'MP'
--   p_datum_od / p_datum_do – po datumu kalkulacije
--   p_pretraga  – broj fakture ili naziv dobavljača
--   p_limit     – najviše redova (NULL = 500)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kalkulacije_pregled $$
CREATE PROCEDURE kalkulacije_pregled(
  IN p_vrsta      VARCHAR(2),
  IN p_datum_od   DATE,
  IN p_datum_do   DATE,
  IN p_pretraga   VARCHAR(100),
  IN p_limit      INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT k.id, k.vrsta_kalkulacije, k.broj, k.godina,
         k.datum_kalkulacije, k.datum_fakture, k.datum_valute, k.broj_fakture,
         p.sifra AS dobavljac_sifra, p.naziv AS dobavljac,
         m.naziv AS magacin,
         k.fakturna_vrijednost, k.iznos_pdv, k.za_placanje,
         k.zavisni_troskovi, k.nabavna_vrijednost, k.vp_vrijednost, k.mp_vrijednost,
         k.status, k.storno_za_id,
         CONCAT(o.vrsta_kalkulacije, ' ', o.broj, '/', o.godina) AS storno_za
    FROM kalkulacije k
    JOIN partneri p ON p.id = k.dobavljac_id
    JOIN magacini m ON m.id = k.magacin_id
    LEFT JOIN kalkulacije o ON o.id = k.storno_za_id
   WHERE (p_vrsta IS NULL OR k.vrsta_kalkulacije = p_vrsta)
     AND (p_datum_od IS NULL OR k.datum_kalkulacije >= p_datum_od)
     AND (p_datum_do IS NULL OR k.datum_kalkulacije <= p_datum_do)
     AND (v_pretraga IS NULL
          OR k.broj_fakture LIKE CONCAT('%', v_pretraga, '%')
          OR p.naziv        LIKE CONCAT('%', v_pretraga, '%'))
   ORDER BY k.datum_kalkulacije DESC, k.id DESC
   LIMIT v_limit;
END $$

-- ---------------------------------------------------------------------
-- kalkulacije_detalji
-- Vraća 3 skupa: zaglavlje, stavke robe, stavke zavisnih troškova.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kalkulacije_detalji $$
CREATE PROCEDURE kalkulacije_detalji(IN p_id INT UNSIGNED)
BEGIN
  SELECT k.*,
         p.sifra AS dobavljac_sifra, p.naziv AS dobavljac, p.jib AS dobavljac_jib,
         m.naziv AS magacin,
         CONCAT(o.vrsta_kalkulacije, ' ', o.broj, '/', o.godina) AS storno_za,
         (SELECT CONCAT(s.vrsta_kalkulacije, ' ', s.broj, '/', s.godina)
            FROM kalkulacije s WHERE s.storno_za_id = k.id) AS stornirana_sa
    FROM kalkulacije k
    JOIN partneri p ON p.id = k.dobavljac_id
    JOIN magacini m ON m.id = k.magacin_id
    LEFT JOIN kalkulacije o ON o.id = k.storno_za_id
   WHERE k.id = p_id;

  SELECT ks.*, a.sifra AS artikal_sifra, a.naziv AS artikal, jm.oznaka AS jedinica_mjere
    FROM kalkulacije_stavke ks
    JOIN artikli a ON a.id = ks.artikal_id
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
   WHERE ks.kalkulacija_id = p_id
   ORDER BY ks.rb;

  SELECT kt.id AS trosak_id, kt.broj_racuna, kt.datum_racuna, kt.tip_dokumenta_kuf,
         p.naziv AS partner,
         kts.id, vt.naziv AS vrsta_troska, a.naziv AS artikal, kts.napomena,
         kts.obracun_pdv, kts.samo_pdv, kts.iznos, kts.iznos_pdv, kts.za_placanje
    FROM kalkulacije_troskovi kt
    JOIN partneri p ON p.id = kt.partner_id
    JOIN kalkulacije_troskovi_stavke kts ON kts.trosak_id = kt.id
    JOIN vrste_troskova vt ON vt.id = kts.vrsta_troska_id
    LEFT JOIN artikli a ON a.id = kts.artikal_id
   WHERE kt.kalkulacija_id = p_id
   ORDER BY kt.id, kts.id;
END $$

-- ---------------------------------------------------------------------
-- kalkulacije_storno
-- Pravi storno dokument (iste vrste, novi broj, negativne količine i
-- iznosi, storno_za_id = original), skida robu sa zaliha, vraća
-- prosječnu nabavnu i cijene u artiklu, original dobija status
-- 'stornirana'. Ništa se ne briše.
-- Storno nije moguć ako je dio robe već izašao iz magacina.
-- Vraća: id, vrsta_kalkulacije, broj, godina storno dokumenta.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS kalkulacije_storno $$
CREATE PROCEDURE kalkulacije_storno(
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
  DECLARE v_storno_za   INT UNSIGNED;
  DECLARE v_oznaka      VARCHAR(30);
  DECLARE v_godina      SMALLINT UNSIGNED;
  DECLARE v_broj        INT UNSIGNED;
  DECLARE v_datum       DATE;
  DECLARE v_trosak_id   INT UNSIGNED;
  DECLARE v_novi_trosak INT UNSIGNED;
  DECLARE v_kraj        TINYINT DEFAULT 0;

  DECLARE c_troskovi CURSOR FOR
    SELECT id FROM kalkulacije_troskovi WHERE kalkulacija_id = p_id ORDER BY id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_kraj = 1;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT vrsta_kalkulacije, magacin_id, status, storno_za_id,
         CONCAT(vrsta_kalkulacije, ' ', broj, '/', godina)
    INTO v_vrsta, v_magacin_id, v_status, v_storno_za, v_oznaka
    FROM kalkulacije
   WHERE id = p_id
     FOR UPDATE;

  IF v_vrsta IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kalkulacija ne postoji.';
  END IF;
  IF v_storno_za IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Storno dokument se ne može stornirati.';
  END IF;
  IF v_status = 'stornirana' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kalkulacija je već stornirana.';
  END IF;

  -- Roba mora još biti na stanju
  IF EXISTS (SELECT 1
               FROM kalkulacije_stavke ks
               LEFT JOIN zalihe z ON z.magacin_id = v_magacin_id AND z.artikal_id = ks.artikal_id
              WHERE ks.kalkulacija_id = p_id
                AND COALESCE(z.kolicina, 0) < ks.kolicina) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Dio robe sa ove kalkulacije je već izašao iz magacina – storno nije moguć.';
  END IF;

  SET v_datum  = UTC_DATE();
  SET v_godina = YEAR(v_datum);

  SELECT COALESCE(MAX(broj), 0) + 1 INTO v_broj
    FROM kalkulacije
   WHERE vrsta_kalkulacije = v_vrsta AND godina = v_godina
     FOR UPDATE;

  -- Zaglavlje storna: isti podaci, iznosi sa minusom
  INSERT INTO kalkulacije (
    godina, vrsta_kalkulacije, broj, magacin_id, dobavljac_id, vrsta,
    broj_fakture, datum_fakture, datum_kalkulacije, datum_valute,
    ino_dobavljac, u_sistemu_pdv, tip_dokumenta_kuf,
    iznos_bez_rabata, iznos_rabata, fakturna_vrijednost, iznos_pdv, za_placanje,
    zavisni_troskovi, nabavna_vrijednost, vp_vrijednost, mp_vrijednost,
    status, storno_za_id, napomena, created_by, updated_by
  )
  SELECT v_godina, vrsta_kalkulacije, v_broj, magacin_id, dobavljac_id, vrsta,
         broj_fakture, datum_fakture, v_datum, datum_valute,
         ino_dobavljac, u_sistemu_pdv, tip_dokumenta_kuf,
         -iznos_bez_rabata, -iznos_rabata, -fakturna_vrijednost, -iznos_pdv, -za_placanje,
         -zavisni_troskovi, -nabavna_vrijednost, -vp_vrijednost, -mp_vrijednost,
         'zakljucena', id, CONCAT('Storno kalkulacije ', v_oznaka),
         p_korisnik_id, p_korisnik_id
    FROM kalkulacije
   WHERE id = p_id;

  SET v_storno_id = LAST_INSERT_ID();

  -- Stavke storna (negativna količina), sa stanjem prije storna
  INSERT INTO kalkulacije_stavke (
    kalkulacija_id, rb, artikal_id, kolicina, cijena,
    rabat_procenat, akcijski_rabat_procenat, fakturna_cijena,
    troskovi_po_jedinici, nabavna_cijena, pdv_stopa, vpc, mpc,
    prethodna_kolicina, prethodna_nabavna, prethodna_vpc, prethodna_mpc
  )
  SELECT v_storno_id, ks.rb, ks.artikal_id, -ks.kolicina, ks.cijena,
         ks.rabat_procenat, ks.akcijski_rabat_procenat, ks.fakturna_cijena,
         ks.troskovi_po_jedinici, ks.nabavna_cijena, ks.pdv_stopa, ks.vpc, ks.mpc,
         COALESCE(z.kolicina, 0), COALESCE(z.prosjecna_nabavna, 0),
         a.veleprodajna_cijena, a.maloprodajna_cijena
    FROM kalkulacije_stavke ks
    JOIN artikli a ON a.id = ks.artikal_id
    LEFT JOIN zalihe z ON z.magacin_id = v_magacin_id AND z.artikal_id = ks.artikal_id
   WHERE ks.kalkulacija_id = p_id;

  -- Zavisni troškovi storna (iznosi sa minusom)
  OPEN c_troskovi;
  petlja: LOOP
    FETCH c_troskovi INTO v_trosak_id;
    IF v_kraj = 1 THEN LEAVE petlja; END IF;

    INSERT INTO kalkulacije_troskovi (
      kalkulacija_id, partner_id, broj_racuna, datum_racuna, tip_dokumenta_kuf,
      iznos, iznos_pdv, za_placanje
    )
    SELECT v_storno_id, partner_id, broj_racuna, datum_racuna, tip_dokumenta_kuf,
           -iznos, -iznos_pdv, -za_placanje
      FROM kalkulacije_troskovi
     WHERE id = v_trosak_id;
    SET v_novi_trosak = LAST_INSERT_ID();

    INSERT INTO kalkulacije_troskovi_stavke (
      trosak_id, vrsta_troska_id, artikal_id, napomena,
      obracun_pdv, samo_pdv, iznos, iznos_pdv, za_placanje
    )
    SELECT v_novi_trosak, vrsta_troska_id, artikal_id, napomena,
           obracun_pdv, samo_pdv, -iznos, -iznos_pdv, -za_placanje
      FROM kalkulacije_troskovi_stavke
     WHERE trosak_id = v_trosak_id
     ORDER BY id;
  END LOOP;
  CLOSE c_troskovi;

  -- Zalihe: prvo prosječna nabavna (dok je kolicina još stara), pa kolicina.
  -- Ako od kalkulacije nije bilo drugih promjena – tačno prethodna cijena;
  -- inače se ulaz izbacuje iz ponderisanog prosjeka.
  UPDATE zalihe z
    JOIN kalkulacije_stavke ks ON ks.artikal_id = z.artikal_id AND ks.kalkulacija_id = p_id
     SET z.prosjecna_nabavna = CASE
           WHEN z.kolicina - ks.kolicina <= 0 THEN ks.prethodna_nabavna
           WHEN z.kolicina = ks.prethodna_kolicina + ks.kolicina THEN ks.prethodna_nabavna
           ELSE GREATEST(0, ROUND((z.kolicina * z.prosjecna_nabavna - ks.kolicina * ks.nabavna_cijena)
                                  / (z.kolicina - ks.kolicina), 4))
         END
   WHERE z.magacin_id = v_magacin_id;

  UPDATE zalihe z
    JOIN kalkulacije_stavke ks ON ks.artikal_id = z.artikal_id AND ks.kalkulacija_id = p_id
     SET z.kolicina = z.kolicina - ks.kolicina
   WHERE z.magacin_id = v_magacin_id;

  UPDATE kalkulacije
     SET status = 'stornirana', updated_by = p_korisnik_id
   WHERE id = p_id;

  -- Cijene u artiklu: VPC/MPC se vraća samo ako je još ona sa ove kalkulacije;
  -- nabavna = zadnja nabavna sa važeće kalkulacije (0 ako je nema)
  UPDATE artikli a
    JOIN kalkulacije_stavke ks ON ks.artikal_id = a.id AND ks.kalkulacija_id = p_id
     SET a.veleprodajna_cijena = IF(v_vrsta = 'VP' AND a.veleprodajna_cijena = ks.vpc,
                                    ks.prethodna_vpc, a.veleprodajna_cijena),
         a.maloprodajna_cijena = IF(v_vrsta = 'MP' AND a.maloprodajna_cijena = ks.mpc,
                                    ks.prethodna_mpc, a.maloprodajna_cijena),
         a.nabavna_cijena = COALESCE((
           SELECT ks2.nabavna_cijena
             FROM kalkulacije_stavke ks2
             JOIN kalkulacije k2 ON k2.id = ks2.kalkulacija_id
            WHERE ks2.artikal_id = a.id
              AND k2.status = 'zakljucena'
              AND k2.storno_za_id IS NULL
            ORDER BY k2.datum_kalkulacije DESC, k2.id DESC
            LIMIT 1), 0),
         a.updated_by = p_korisnik_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'kalkulacije', p_id, 'UPDATE',
          JSON_OBJECT('status', 'zakljucena'),
          JSON_OBJECT('status', 'stornirana', 'storno_id', v_storno_id,
                      'storno', CONCAT(v_vrsta, ' ', v_broj, '/', v_godina)),
          p_ip_adresa);

  COMMIT;

  SELECT v_storno_id AS id, v_vrsta AS vrsta_kalkulacije, v_broj AS broj, v_godina AS godina;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (6, 'procedure_kalkulacije');
