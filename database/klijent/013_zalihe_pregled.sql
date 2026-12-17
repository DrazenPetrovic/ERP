-- =====================================================================
-- OKVIR – baza klijenta, migracija 013: pregled stanja zaliha
--
-- Pokrenuti u Workbench-u kao root, za svakog klijenta posebno,
-- POSLIJE 005, 008 i 010. Prije pokretanja promijeniti okvir_k0001 u
-- bazu tog klijenta. Fajl sadrži samo proceduru – smije se ponovo
-- pokretati. (EXECUTE pravo za okvir_app je već dato u 002.)
--
-- Procedure:
--   zalihe_pregled – trenutno stanje svih artikala sa zalihom:
--                    jedan red po artiklu, VP i MP stanje jedno pored drugog
-- =====================================================================

USE okvir_k0001;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

DELIMITER $$

-- ---------------------------------------------------------------------
-- zalihe_pregled
--   p_pretraga – šifra, naziv ili barkod (NULL = svi)
--   p_grupa_id – samo artikli te grupe (NULL = sve)
--   p_filter   – NULL/'svi'       svi artikli sa zalihom (i oni sa 0)
--                'na_stanju'      stanje različito od 0 u bilo kom magacinu
--                'minus'          negativno stanje u nekom magacinu
--                'ispod_minimuma' ukupno stanje ispod minimalne zalihe
--   p_limit    – najviše redova (NULL = 500, najviše 2000)
--
-- Količine i vrijednosti se sabiraju po vrsti magacina (ako klijent ima
-- više VP ili više MP magacina). Vrijednosti:
--   *_nabavna_vrijednost = količina × prosječna nabavna (iz zaliha)
--   vp_prodajna_vrijednost = VP količina × VPC (bez PDV-a)
--   mp_prodajna_vrijednost = MP količina × MPC (sa PDV-om)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS zalihe_pregled $$
CREATE PROCEDURE zalihe_pregled(
  IN p_pretraga  VARCHAR(100),
  IN p_grupa_id  INT UNSIGNED,
  IN p_filter    VARCHAR(20),
  IN p_limit     INT UNSIGNED
)
BEGIN
  DECLARE v_pretraga VARCHAR(100);
  DECLARE v_limit    INT UNSIGNED;

  SET v_pretraga = NULLIF(TRIM(p_pretraga), '');
  SET v_limit    = LEAST(COALESCE(p_limit, 500), 2000);

  SELECT x.*
    FROM (
      SELECT a.id, a.sifra, a.barkod, a.naziv,
             jm.oznaka AS jedinica_mjere,
             g.naziv   AS grupa,
             ps.stopa  AS stopa_pdv,
             a.min_zaliha,
             a.veleprodajna_cijena, a.maloprodajna_cijena,
             COALESCE(SUM(IF(m.vrsta = 'veleprodaja', z.kolicina, 0)), 0) AS vp_kolicina,
             COALESCE(SUM(IF(m.vrsta = 'maloprodaja', z.kolicina, 0)), 0) AS mp_kolicina,
             COALESCE(SUM(IF(m.vrsta = 'veleprodaja',
                             ROUND(z.kolicina * z.prosjecna_nabavna, 2), 0)), 0) AS vp_nabavna_vrijednost,
             COALESCE(SUM(IF(m.vrsta = 'maloprodaja',
                             ROUND(z.kolicina * z.prosjecna_nabavna, 2), 0)), 0) AS mp_nabavna_vrijednost,
             ROUND(COALESCE(SUM(IF(m.vrsta = 'veleprodaja', z.kolicina, 0)), 0)
                   * a.veleprodajna_cijena, 2) AS vp_prodajna_vrijednost,
             ROUND(COALESCE(SUM(IF(m.vrsta = 'maloprodaja', z.kolicina, 0)), 0)
                   * a.maloprodajna_cijena, 2) AS mp_prodajna_vrijednost,
             MAX(IF(m.vrsta = 'veleprodaja', z.prosjecna_nabavna, NULL)) AS vp_prosjecna_nabavna,
             MAX(IF(m.vrsta = 'maloprodaja', z.prosjecna_nabavna, NULL)) AS mp_prosjecna_nabavna
        FROM artikli a
        JOIN vrste_artikala v  ON v.id  = a.vrsta_id AND v.vodi_zalihu = 1
        JOIN jedinice_mjere jm ON jm.id = a.jedinica_mjere_id
        JOIN poreske_stope ps  ON ps.id = a.poreska_stopa_id
        LEFT JOIN grupe_artikala g ON g.id = a.grupa_id
        LEFT JOIN zalihe z     ON z.artikal_id = a.id
        LEFT JOIN magacini m   ON m.id = z.magacin_id AND m.aktivan = 1 AND m.deleted_at IS NULL
       WHERE a.deleted_at IS NULL
         AND (v_pretraga IS NULL
              OR a.sifra  LIKE CONCAT('%', v_pretraga, '%')
              OR a.naziv  LIKE CONCAT('%', v_pretraga, '%')
              OR a.barkod LIKE CONCAT('%', v_pretraga, '%'))
         AND (p_grupa_id IS NULL OR a.grupa_id = p_grupa_id)
       GROUP BY a.id
    ) x
   WHERE COALESCE(p_filter, 'svi') = 'svi'
      OR (p_filter = 'na_stanju' AND (x.vp_kolicina <> 0 OR x.mp_kolicina <> 0))
      OR (p_filter = 'minus' AND (x.vp_kolicina < 0 OR x.mp_kolicina < 0))
      OR (p_filter = 'ispod_minimuma' AND x.min_zaliha IS NOT NULL
          AND x.vp_kolicina + x.mp_kolicina < x.min_zaliha)
   ORDER BY x.naziv, x.sifra
   LIMIT v_limit;
END $$

DELIMITER ;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (13, 'zalihe_pregled');
