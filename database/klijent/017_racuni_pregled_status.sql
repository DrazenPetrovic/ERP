-- =====================================================================
-- OKVIR – baza klijenta, migracija 017: pregled računa – filter statusa
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 016. Prije pokretanja promijeniti okvir_k0001 u bazu tog
-- klijenta.
--
-- Procedura racuni_pregled dobija novi parametar p_status:
--   NULL         – svi računi
--   'aktivni'    – zaključeni računi koji nisu stornirani (bez storno
--                  dokumenata)
--   'stornirani' – računi koji su stornirani
--   'storno'     – storno dokumenti (oni koji storniraju neki račun)
--
-- Zamjenjuje proceduru racuni_pregled iz 012.
-- Može se pokrenuti više puta.
-- =====================================================================

USE okvir_k0001;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

DELIMITER $$

-- ---------------------------------------------------------------------
-- racuni_pregled
-- Svi parametri su opcioni (NULL = bez filtera):
--   p_vrsta     – 'VP' ili 'MP'
--   p_datum_od / p_datum_do – po datumu računa
--   p_pretraga  – broj računa (npr. 12/2026), fiskalni broj ili kupac
--   p_fiskalni  – 'nefiskalizovani' = samo ceka/greska
--   p_status    – 'aktivni', 'stornirani' ili 'storno'
--   p_limit     – najviše redova (NULL = 500)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS racuni_pregled $$
CREATE PROCEDURE racuni_pregled(
  IN p_vrsta      VARCHAR(2),
  IN p_datum_od   DATE,
  IN p_datum_do   DATE,
  IN p_pretraga   VARCHAR(100),
  IN p_fiskalni   VARCHAR(20),
  IN p_status     VARCHAR(20),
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
         (SELECT CONCAT(s.vrsta_racuna, ' ', s.broj, '/', s.godina)
            FROM racuni s WHERE s.storno_za_id = r.id) AS storniran_sa,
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
     AND (p_status IS NULL
          OR (p_status = 'aktivni'   AND r.status = 'zakljucen' AND r.storno_za_id IS NULL)
          OR (p_status = 'stornirani' AND r.status = 'storniran')
          OR (p_status = 'storno'    AND r.storno_za_id IS NOT NULL))
     AND (v_pretraga IS NULL
          OR CONCAT(r.broj, '/', r.godina) LIKE CONCAT(v_pretraga, '%')
          OR r.fiskalni_broj LIKE CONCAT('%', v_pretraga, '%')
          OR p.naziv         LIKE CONCAT('%', v_pretraga, '%'))
   ORDER BY r.datum_racuna DESC, r.id DESC
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (17, 'racuni_pregled_status');
