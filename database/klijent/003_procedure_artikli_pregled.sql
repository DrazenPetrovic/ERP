-- =====================================================================
-- OKVIR – baza klijenta, migracija 003: procedura artikli_pregled
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- (EXECUTE pravo za okvir_app je već dato u 002.)
-- =====================================================================

USE okvir_k0001;

DELIMITER $$

-- ---------------------------------------------------------------------
-- artikli_pregled
-- Svi parametri su opcioni (NULL = bez filtera):
--   p_pretraga    – dio šifre, naziva ili barkoda
--   p_grupa_id    – samo artikli iz grupe
--   p_tip         – roba / usluga / proizvod / materijal
--   p_samo_aktivni – 1 = samo aktivni artikli
--   p_limit       – najviše redova (NULL = 500)
-- Obrisani artikli (deleted_at) se nikad ne prikazuju.
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS artikli_pregled $$
CREATE PROCEDURE artikli_pregled(
  IN p_pretraga      VARCHAR(100),
  IN p_grupa_id      INT UNSIGNED,
  IN p_tip           VARCHAR(20),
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
         a.tip,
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
    JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
    JOIN poreske_stope  ps ON ps.id = a.poreska_stopa_id
    LEFT JOIN grupe_artikala g ON g.id = a.grupa_id
   WHERE a.deleted_at IS NULL
     AND (v_pretraga IS NULL
          OR a.sifra  LIKE CONCAT('%', v_pretraga, '%')
          OR a.naziv  LIKE CONCAT('%', v_pretraga, '%')
          OR a.barkod LIKE CONCAT('%', v_pretraga, '%'))
     AND (p_grupa_id IS NULL OR a.grupa_id = p_grupa_id)
     AND (p_tip IS NULL OR a.tip = p_tip)
     AND (COALESCE(p_samo_aktivni, 0) = 0 OR a.aktivan = 1)
   ORDER BY a.naziv, a.sifra
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (3, 'procedure_artikli_pregled');
