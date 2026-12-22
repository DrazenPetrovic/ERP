-- =====================================================================
-- 2) PROVJERA – ništa ne mijenja, samo prikazuje.
-- Pokreni posle dump-a. Svaki SELECT daje svoj rezultat (tab u Workbench-u).
-- =====================================================================

USE okvir_k0001;

-- 2.1 koliko je redova u staroj tabeli
SELECT COUNT(*) AS ukupno_u_starom FROM artikli_stari;

-- 2.2 jedinice mjere / vrste / porez u starim podacima
SELECT JM, vrsta_artikla, porez, COUNT(*) AS broj
  FROM artikli_stari
 GROUP BY JM, vrsta_artikla, porez;

-- 2.3 šifarnici koje prenos koristi – NIJEDAN ne smije biti NULL
SELECT (SELECT id FROM jedinice_mjere WHERE oznaka = 'kom' LIMIT 1)            AS jm_kom_id,
       (SELECT id FROM poreske_stope WHERE stopa = 17.00 ORDER BY id LIMIT 1)  AS pdv_17_id,
       (SELECT id FROM poreske_stope WHERE fiskalna_oznaka = 'K' LIMIT 1)      AS pdv_0_id,
       (SELECT COUNT(*) FROM vrste_artikala WHERE id IN (1, 3))                AS vrste_1_i_3;

-- 2.4 šifre koje već postoje u artikli (one se preskaču)
SELECT s.sifra_artikla, a.sifra, a.naziv
  FROM artikli_stari s
  JOIN artikli a
    ON a.sifra = CONVERT(LPAD(s.sifra_artikla, GREATEST(5, CHAR_LENGTH(s.sifra_artikla)), '0')
                      USING utf8mb4) COLLATE utf8mb4_unicode_ci;

-- 2.5 pravi barkodovi (8+ cifara) koji se ponavljaju (ti idu bez barkoda)
SELECT TRIM(barkod) AS barkod, COUNT(*) AS broj
  FROM artikli_stari
 WHERE TRIM(barkod) REGEXP '^[0-9]{8,}$'
 GROUP BY TRIM(barkod)
HAVING COUNT(*) > 1;
