-- =====================================================================
-- PARTNERI 2) PROVJERA – ništa ne mijenja, samo prikazuje.
-- Pokreni posle dump-a. Svaki SELECT daje svoj rezultat (tab u Workbench-u).
-- =====================================================================

USE okvir_k0001;

-- 2.1 koliko je redova u staroj tabeli
SELECT COUNT(*) AS ukupno_u_starom,
       SUM(aktivan = 0) AS neaktivnih
  FROM partneri_stari;

-- 2.2 kako će izgledati prenos (prvih 200)
SELECT sifra_partnera, nova_sifra, naziv_c AS naziv, adresa_c AS adresa,
       sifra_grada, naziv_grada, mjesto_id_novi,
       JIB, jib_novi, PIB, pdv_novi, mb_c AS maticni_broj, Valuta AS rok_dana
  FROM partneri_stari_v
 ORDER BY sifra_partnera
 LIMIT 200;

-- 2.3 JIB / PDV koji se ne mogu prenijeti ili su dopunjeni iz drugog polja
SELECT sifra_partnera, naziv_c AS naziv, JIB, PIB, jib_novi, pdv_novi,
       CASE
         WHEN jib_novi IS NULL AND jib_c NOT IN ('', '0') THEN 'JIB neispravan – ide prazan'
         WHEN jib_novi IS NOT NULL AND jib_novi <> jib_c THEN 'JIB dopunjen iz PIB-a'
         WHEN pdv_novi IS NULL AND pib_c NOT IN ('', '0') THEN 'PIB neispravan – ide prazan'
         WHEN pdv_novi IS NOT NULL AND pdv_novi <> pib_c THEN 'PDV broj dopunjen iz JIB-a'
         WHEN jib_novi LIKE '4%' AND pdv_novi <> SUBSTRING(jib_novi, 2)
              THEN 'JIB i PIB se ne slažu – provjeriti ručno'
       END AS napomena
  FROM partneri_stari_v
HAVING napomena IS NOT NULL
 ORDER BY sifra_partnera;

-- 2.4 stari gradovi i šta se s njima radi u prenosu
--     'povezan'          – već postoji u šifarniku mjesta
--     'novo mjesto'      – upisaće se u mjesta (BiH, entitet poznat)
--     'NE PRENOSI SE'    – nema entitet ili nema naziv; partneri iz tog
--                          grada idu bez mjesta (bira se kasnije u formi).
--                          Popravka: UPDATE gradovi_stari SET Entitet = 1/2/3 ...
SELECT g.Sifra_grada, g.Naziv_grada, g.PTT, g.Entitet, g.sifra_drzave,
       g.entitet_novi, g.mjesto_id, m.naziv AS mjesto_u_sifarniku,
       m.postanski_broj AS ptt_u_sifarniku,
       CASE WHEN g.mjesto_id IS NOT NULL                       THEN 'povezan'
            WHEN g.naziv_c IS NOT NULL AND g.drzava_novi = 'BA' THEN 'novo mjesto'
            ELSE 'NE PRENOSI SE'
       END AS akcija,
       (SELECT COUNT(*) FROM partneri_stari s WHERE s.sifra_grada = g.Sifra_grada)
                                                              AS broj_partnera
  FROM gradovi_stari_v g
  LEFT JOIN mjesta m ON m.id = g.mjesto_id
 ORDER BY akcija DESC, g.Sifra_grada;

-- 2.4a partneri čija šifra grada ne postoji u staroj tabeli gradova
SELECT s.sifra_grada, COUNT(*) AS broj_partnera
  FROM partneri_stari s
 WHERE NOT EXISTS (SELECT 1 FROM gradovi_stari g WHERE g.Sifra_grada = s.sifra_grada)
 GROUP BY s.sifra_grada;

-- 2.5 šifre koje već postoje u partneri (one se preskaču)
SELECT s.sifra_partnera, p.sifra, p.naziv
  FROM partneri_stari_v s
  JOIN partneri p ON p.sifra = s.nova_sifra;

-- 2.6 isti JIB kod više partnera (dozvoljeno – npr. poslovnice, ali provjeriti)
SELECT jib_novi, COUNT(*) AS broj, GROUP_CONCAT(sifra_partnera ORDER BY sifra_partnera) AS sifre
  FROM partneri_stari_v
 WHERE jib_novi IS NOT NULL
 GROUP BY jib_novi
HAVING COUNT(*) > 1;
