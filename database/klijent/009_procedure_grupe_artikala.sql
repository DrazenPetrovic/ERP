-- =====================================================================
-- OKVIR – baza klijenta, migracija 009: procedure za grupe artikala
--
-- Tabela grupe_artikala već postoji (001). Artikal pamti grupu kao broj
-- (artikli.grupa_id INT -> grupe_artikala.id). Grupe mogu imati podgrupe
-- (nadredjena_id).
--
-- Procedure:
--   grupe_artikala_pregled   – lista grupa (zamjenjuje verziju iz 002,
--                              dobija parametar p_samo_aktivne)
--   grupe_artikala_unos      – nova grupa
--   grupe_artikala_izmjena   – naziv, šifra, nadređena grupa, aktivna
--   grupe_artikala_brisanje  – soft delete (deleted_at); nije moguće dok
--                              grupa ima artikle ili podgrupe
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- (EXECUTE pravo za okvir_app je već dato u 002.)
-- =====================================================================

USE okvir_k0001;

DELIMITER $$

-- ---------------------------------------------------------------------
-- grupe_artikala_pregled
--   p_samo_aktivne – 1 = samo aktivne (padajuće liste), 0 = sve
-- Obrisane (deleted_at) se nikad ne prikazuju.
-- broj_artikala = artikli direktno u toj grupi (bez podgrupa).
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS grupe_artikala_pregled $$
CREATE PROCEDURE grupe_artikala_pregled(IN p_samo_aktivne TINYINT)
BEGIN
  SELECT g.id, g.sifra, g.naziv, g.nadredjena_id, g.aktivna,
         (SELECT COUNT(*) FROM artikli a
           WHERE a.grupa_id = g.id AND a.deleted_at IS NULL) AS broj_artikala
    FROM grupe_artikala g
   WHERE g.deleted_at IS NULL
     AND (COALESCE(p_samo_aktivne, 1) = 0 OR g.aktivna = 1)
   ORDER BY g.naziv;
END $$

-- ---------------------------------------------------------------------
-- grupe_artikala_unos
-- Šifra je opciona – prazna = sljedeći broj (001, 002, ...).
-- Isti naziv ne smije postojati dva puta unutar iste nadređene grupe.
-- Vraća: novu grupu.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS grupe_artikala_unos $$
CREATE PROCEDURE grupe_artikala_unos(
  IN p_sifra           VARCHAR(20),
  IN p_naziv           VARCHAR(150),
  IN p_nadredjena_id   INT UNSIGNED,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_sifra  VARCHAR(20);
  DECLARE v_naziv  VARCHAR(150);
  DECLARE v_broj   BIGINT UNSIGNED;
  DECLARE v_id     INT UNSIGNED;
  DECLARE v_poruka VARCHAR(255);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_sifra = NULLIF(TRIM(p_sifra), '');
  SET v_naziv = NULLIF(TRIM(p_naziv), '');

  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv grupe je obavezan.';
  END IF;

  IF p_nadredjena_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM grupe_artikala
        WHERE id = p_nadredjena_id AND deleted_at IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrana nadređena grupa ne postoji.';
  END IF;

  IF EXISTS (SELECT 1 FROM grupe_artikala
              WHERE naziv = v_naziv AND deleted_at IS NULL
                AND nadredjena_id <=> p_nadredjena_id) THEN
    SET v_poruka = CONCAT('Grupa "', v_naziv, '" već postoji na tom mjestu.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  START TRANSACTION;

  IF v_sifra IS NULL THEN
    SELECT COALESCE(MAX(CAST(sifra AS UNSIGNED)), 0) + 1
      INTO v_broj
      FROM grupe_artikala
     WHERE sifra REGEXP '^[0-9]+$'
       FOR UPDATE;
    SET v_sifra = LPAD(v_broj, GREATEST(3, CHAR_LENGTH(v_broj)), '0');
  END IF;

  -- Šifra je jedinstvena i među obrisanim grupama (UNIQUE ključ)
  IF EXISTS (SELECT 1 FROM grupe_artikala WHERE sifra = v_sifra) THEN
    SET v_poruka = CONCAT('Šifra grupe ', v_sifra, ' je već zauzeta.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  INSERT INTO grupe_artikala (sifra, naziv, nadredjena_id, created_by, updated_by)
  VALUES (v_sifra, v_naziv, p_nadredjena_id, p_korisnik_id, p_korisnik_id);

  SET v_id = LAST_INSERT_ID();

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'grupe_artikala', v_id, 'INSERT',
          JSON_OBJECT('sifra', v_sifra, 'naziv', v_naziv, 'nadredjena_id', p_nadredjena_id),
          p_ip_adresa);

  COMMIT;

  SELECT id, sifra, naziv, nadredjena_id, aktivna, 0 AS broj_artikala
    FROM grupe_artikala WHERE id = v_id;
END $$

-- ---------------------------------------------------------------------
-- grupe_artikala_izmjena
-- Grupa ne može biti sama sebi nadređena, ni ispod svoje podgrupe.
-- Vraća: izmijenjenu grupu.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS grupe_artikala_izmjena $$
CREATE PROCEDURE grupe_artikala_izmjena(
  IN p_id              INT UNSIGNED,
  IN p_sifra           VARCHAR(20),
  IN p_naziv           VARCHAR(150),
  IN p_nadredjena_id   INT UNSIGNED,
  IN p_aktivna         TINYINT,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_sifra    VARCHAR(20);
  DECLARE v_naziv    VARCHAR(150);
  DECLARE v_tekuca   INT UNSIGNED;
  DECLARE v_dubina   INT DEFAULT 0;
  DECLARE v_stari    JSON;
  DECLARE v_poruka   VARCHAR(255);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_sifra = NULLIF(TRIM(p_sifra), '');
  SET v_naziv = NULLIF(TRIM(p_naziv), '');

  SELECT JSON_OBJECT('sifra', sifra, 'naziv', naziv,
                     'nadredjena_id', nadredjena_id, 'aktivna', aktivna)
    INTO v_stari
    FROM grupe_artikala
   WHERE id = p_id AND deleted_at IS NULL;

  IF v_stari IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Grupa ne postoji.';
  END IF;

  IF v_naziv IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Naziv grupe je obavezan.';
  END IF;

  IF v_sifra IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Šifra grupe je obavezna.';
  END IF;

  IF EXISTS (SELECT 1 FROM grupe_artikala WHERE sifra = v_sifra AND id <> p_id) THEN
    SET v_poruka = CONCAT('Šifra grupe ', v_sifra, ' je već zauzeta.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  IF p_nadredjena_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM grupe_artikala
                    WHERE id = p_nadredjena_id AND deleted_at IS NULL) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Izabrana nadređena grupa ne postoji.';
    END IF;

    -- Od nove nadređene ide se prema vrhu: ako se naiđe na ovu grupu – krug
    SET v_tekuca = p_nadredjena_id;
    WHILE v_tekuca IS NOT NULL AND v_dubina < 100 DO
      IF v_tekuca = p_id THEN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'Grupa ne može biti ispod same sebe ni ispod svoje podgrupe.';
      END IF;
      SET v_tekuca = (SELECT nadredjena_id FROM grupe_artikala WHERE id = v_tekuca);
      SET v_dubina = v_dubina + 1;
    END WHILE;
  END IF;

  IF EXISTS (SELECT 1 FROM grupe_artikala
              WHERE naziv = v_naziv AND id <> p_id AND deleted_at IS NULL
                AND nadredjena_id <=> p_nadredjena_id) THEN
    SET v_poruka = CONCAT('Grupa "', v_naziv, '" već postoji na tom mjestu.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  START TRANSACTION;

  UPDATE grupe_artikala
     SET sifra         = v_sifra,
         naziv         = v_naziv,
         nadredjena_id = p_nadredjena_id,
         aktivna       = IF(p_aktivna = 0, 0, 1),
         updated_by    = p_korisnik_id
   WHERE id = p_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, novi_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'grupe_artikala', p_id, 'UPDATE',
          v_stari,
          JSON_OBJECT('sifra', v_sifra, 'naziv', v_naziv,
                      'nadredjena_id', p_nadredjena_id, 'aktivna', IF(p_aktivna = 0, 0, 1)),
          p_ip_adresa);

  COMMIT;

  SELECT g.id, g.sifra, g.naziv, g.nadredjena_id, g.aktivna,
         (SELECT COUNT(*) FROM artikli a
           WHERE a.grupa_id = g.id AND a.deleted_at IS NULL) AS broj_artikala
    FROM grupe_artikala g WHERE g.id = p_id;
END $$

-- ---------------------------------------------------------------------
-- grupe_artikala_brisanje – soft delete
-- Nije moguće dok grupa ima artikle ili podgrupe (prvo ih premjestiti).
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS grupe_artikala_brisanje $$
CREATE PROCEDURE grupe_artikala_brisanje(
  IN p_id              INT UNSIGNED,
  IN p_korisnik_id     INT UNSIGNED,
  IN p_korisnicko_ime  VARCHAR(50),
  IN p_ip_adresa       VARCHAR(45)
)
BEGIN
  DECLARE v_stari  JSON;
  DECLARE v_broj   INT;
  DECLARE v_poruka VARCHAR(255);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SELECT JSON_OBJECT('sifra', sifra, 'naziv', naziv,
                     'nadredjena_id', nadredjena_id, 'aktivna', aktivna)
    INTO v_stari
    FROM grupe_artikala
   WHERE id = p_id AND deleted_at IS NULL;

  IF v_stari IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Grupa ne postoji.';
  END IF;

  SELECT COUNT(*) INTO v_broj
    FROM artikli WHERE grupa_id = p_id AND deleted_at IS NULL;
  IF v_broj > 0 THEN
    SET v_poruka = CONCAT('Grupa ima ', v_broj, ' artikala – prvo ih premjestite u drugu grupu.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = v_poruka;
  END IF;

  IF EXISTS (SELECT 1 FROM grupe_artikala
              WHERE nadredjena_id = p_id AND deleted_at IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Grupa ima podgrupe – prvo njih obrišite ili premjestite.';
  END IF;

  START TRANSACTION;

  UPDATE grupe_artikala
     SET deleted_at = UTC_TIMESTAMP(), aktivna = 0, updated_by = p_korisnik_id
   WHERE id = p_id;

  INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                         stari_podaci, ip_adresa)
  VALUES (p_korisnik_id, p_korisnicko_ime, 'grupe_artikala', p_id, 'DELETE',
          v_stari, p_ip_adresa);

  COMMIT;

  SELECT p_id AS id;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (9, 'procedure_grupe_artikala');
