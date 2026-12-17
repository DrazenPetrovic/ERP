-- =====================================================================
-- OKVIR – baza klijenta, migracija 016: MP račun – cijena i rabat
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 015. Prije pokretanja promijeniti okvir_k0001 u bazu tog
-- klijenta.
--
-- Na maloprodajnom računu operater ne mijenja MPC i ne unosi rabat:
--   cijena = trenutna MPC artikla (artikli.maloprodajna_cijena)
--   rabat  = 0
-- Vrijednosti koje stignu u JSON-u za MP se zanemaruju. Artikal bez
-- MPC ne može na MP račun.
--
-- Na veleprodajnom računu operater ne mijenja VPC – mijenja se samo
-- rabat: cijena = trenutna VPC artikla (artikli.veleprodajna_cijena),
-- osnova i PDV se računaju. Artikal bez VPC ne može na VP račun.
-- Operater unosi ILI rabat % ILI osnovu (cijenu bez PDV-a poslije
-- rabata); iz osnove se računa rabat. Osnova ne smije biti ispod
-- nabavne cijene (prosječna nabavna u VP magacinu, inače nabavna
-- artikla) ni iznad VPC.
--
-- MP račun bez kupca = "Razni kupac" (kupac koji dođe ad hoc, bez
-- evidencije): partner_id ostaje NULL, a u kartici artikla piše
-- "Razni kupac" (ranije "Krajnji kupac").
--
-- VP račun – način plaćanja samo virman, kartica ili ček.
--
-- Zamjenjuje procedure racuni_unos i racuni_artikli iz 012 i pogled
-- magacin_promet iz 015.
-- Može se pokrenuti više puta.
-- =====================================================================

USE okvir_k0001;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- magacin_promet (zamjenjuje verziju iz 015) – "Razni kupac"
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
       COALESCE(p.naziv, 'Razni kupac'),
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
-- racuni_artikli (zamjenjuje verziju iz 012) – dodata prosjecna_nabavna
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
         COALESCE(z.kolicina, 0) AS zaliha,
         -- najniža dozvoljena osnova na VP računu
         COALESCE(NULLIF(z.prosjecna_nabavna, 0), a.nabavna_cijena, 0) AS prosjecna_nabavna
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
-- racuni_unos (zamjenjuje verziju iz 012)
-- Stavka: { "artikal_id", "kolicina", "rabat", "osnova" }
--   VP: "osnova" (ako je poslata) ima prednost nad "rabat"
--   MP: rabat i osnova se zanemaruju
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
  DECLARE v_art_mpc         DECIMAL(15,4);
  DECLARE v_art_vpc         DECIMAL(15,4);
  DECLARE v_osnova          DECIMAL(15,4);
  DECLARE v_min_osnova      DECIMAL(15,4);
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

  IF v_vrsta = 'VP' AND v_nacin NOT IN ('virman','kartica','cek') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VP račun se plaća virmanom, karticom ili čekom.';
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
    SET v_cijena = NULL;
    SET v_rabat  = 0;
    SET v_osnova = NULL;
    IF v_vrsta = 'VP' THEN
      IF JSON_TYPE(JSON_EXTRACT(p_json, CONCAT(v_p, '.osnova'))) IN ('STRING','INTEGER','DECIMAL','DOUBLE') THEN
        SET v_osnova = JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.osnova')));
      ELSE
        SET v_rabat  = COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_json, CONCAT(v_p, '.rabat'))), 0);
      END IF;
    END IF;

    SET v_stopa = NULL;
    SET v_vodi_zalihu = NULL;
    SELECT ps.stopa, ps.fiskalna_oznaka, v.vodi_zalihu, a.naziv, a.nabavna_cijena,
           COALESCE(a.maloprodajna_cijena, 0), COALESCE(a.veleprodajna_cijena, 0)
      INTO v_stopa, v_oznaka, v_vodi_zalihu, v_naziv, v_art_nabavna, v_art_mpc, v_art_vpc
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

    -- MP: cijena je uvijek MPC artikla, bez rabata (operater ih ne mijenja)
    IF v_vrsta = 'MP' THEN
      IF v_art_mpc <= 0 THEN
        SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60),
                              '" nema MPC – prvo uradite kalkulaciju ili nivelaciju.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;
      SET v_cijena = v_art_mpc;
      SET v_rabat  = 0;
    END IF;

    -- VP: cijena je uvijek VPC artikla; operater mijenja samo rabat
    IF v_vrsta = 'VP' THEN
      IF v_art_vpc <= 0 THEN
        SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60),
                              '" nema VPC – prvo uradite kalkulaciju ili nivelaciju.');
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
      END IF;
      SET v_cijena = v_art_vpc;

      -- Unesena osnova: rabat se računa iz nje
      IF v_osnova IS NOT NULL THEN
        IF v_osnova <= 0 THEN
          SET v_poruka = CONCAT('Stavka ', v_i + 1, ': osnova mora biti veća od 0.');
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
        END IF;
        IF v_osnova > v_cijena THEN
          SET v_poruka = CONCAT('Stavka ', v_i + 1, ': osnova ne može biti veća od VPC (',
                                FORMAT(v_cijena, 2, 'de_DE'), ').');
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
        END IF;
        SET v_rabat = ROUND((v_cijena - v_osnova) * 100 / v_cijena, 2);
      END IF;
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
      SET v_c_bez = IF(v_osnova IS NOT NULL, ROUND(v_osnova, 4),
                       ROUND(v_cijena * (100 - v_rabat) / 100, 4));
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

    -- VP: osnova ne smije biti ispod nabavne cijene
    IF v_vrsta = 'VP' THEN
      SET v_min_osnova = COALESCE(NULLIF(v_nabavna, 0), v_art_nabavna, 0);
      IF v_c_bez < v_min_osnova THEN
        SET v_poruka = CONCAT('Stavka ', v_i + 1, ': "', LEFT(v_naziv, 60),
                              '" – osnova ', FORMAT(v_c_bez, 2, 'de_DE'),
                              ' je ispod nabavne cijene ', FORMAT(v_min_osnova, 2, 'de_DE'), '.');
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

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (16, 'racuni_mp_cijena');
