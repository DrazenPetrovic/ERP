-- =====================================================================
-- 3) PRENOS – iz artikli_stari u artikli.
-- Pokreni tek kad 2_provjera.sql u koraku 2.3 nema nijedan NULL.
-- Šifre se dopunjuju nulama na 5 mjesta (1 -> 00001), kao u artikli_unos.
-- Preskaču se artikli čija šifra ili pravi barkod već postoji.
-- Ne prenosi se kolicina_na_stanju (to ide kroz početno stanje).
-- =====================================================================

USE okvir_k0001;

-- 3.1 id-evi iz šifarnika
SET @jm_kom = (SELECT id FROM jedinice_mjere WHERE oznaka = 'kom' LIMIT 1);
SET @pdv_17 = (SELECT id FROM poreske_stope WHERE stopa = 17.00 ORDER BY id LIMIT 1);
SET @pdv_0  = COALESCE((SELECT id FROM poreske_stope WHERE fiskalna_oznaka = 'K' LIMIT 1), @pdv_17);
-- 0 = šifre 1-1000 aktivne, 1 = šifre 1-1000 neaktivne
SET @sakrij_interne = 0;

SELECT @jm_kom AS jm_kom, @pdv_17 AS pdv_17, @pdv_0 AS pdv_0;

-- 3.2 broj artikala prije prenosa
SET @prije = (SELECT COUNT(*) FROM artikli);

-- 3.3 prenos
START TRANSACTION;

INSERT INTO artikli (
  sifra, barkod, naziv, opis, vrsta_id,
  jedinica_mjere_id, grupa_id, poreska_stopa_id, dobavljac_id,
  nabavna_cijena, veleprodajna_cijena, maloprodajna_cijena,
  min_zaliha, aktivan, created_by, updated_by
)
SELECT
  x.nova_sifra,
  CASE WHEN u.barkod IS NOT NULL THEN x.barkod_cist END,
  COALESCE(NULLIF(TRIM(x.naziv_artikla), ''), CONCAT('ARTIKAL ', x.sifra_artikla)),
  NULL,
  CASE WHEN x.vrsta_artikla = 3 THEN 3 ELSE 1 END,
  @jm_kom,
  NULL,
  CASE WHEN COALESCE(x.porez, 0) = 0 THEN @pdv_0 ELSE @pdv_17 END,
  NULL,
  ROUND(COALESCE(x.nabavna_cijena, 0), 4),
  0,
  ROUND(COALESCE(x.maloprodajna_cijena, 0), 4),
  NULL,
  CASE WHEN @sakrij_interne = 1 AND x.sifra_artikla <= 1000 THEN 0 ELSE 1 END,
  NULL, NULL
FROM (
  SELECT s.*,
         CONVERT(LPAD(s.sifra_artikla, GREATEST(5, CHAR_LENGTH(s.sifra_artikla)), '0')
              USING utf8mb4) COLLATE utf8mb4_unicode_ci              AS nova_sifra,
         CONVERT(TRIM(s.barkod) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS barkod_cist
    FROM artikli_stari s
) x
LEFT JOIN (
  -- samo pravi barkodovi (8+ cifara) koji se ne ponavljaju
  SELECT CONVERT(TRIM(barkod) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS barkod
    FROM artikli_stari
   WHERE TRIM(barkod) REGEXP '^[0-9]{8,}$'
   GROUP BY TRIM(barkod)
  HAVING COUNT(*) = 1
) u ON u.barkod = x.barkod_cist
WHERE NOT EXISTS (SELECT 1 FROM artikli a WHERE a.sifra = x.nova_sifra)
  AND NOT EXISTS (SELECT 1 FROM artikli a
                   WHERE u.barkod IS NOT NULL
                     AND a.barkod = x.barkod_cist)
ORDER BY x.sifra_artikla;

COMMIT;

-- 3.4 rezultat
SELECT (SELECT COUNT(*) FROM artikli_stari)                          AS u_starom,
       (SELECT COUNT(*) FROM artikli) - @prije                       AS preneseno,
       (SELECT COUNT(*) FROM artikli_stari)
         - ((SELECT COUNT(*) FROM artikli) - @prije)                 AS preskoceno;

-- kad je sve provjereno, pomoćna tabela se može obrisati:
-- DROP TABLE artikli_stari;
