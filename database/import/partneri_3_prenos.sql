-- =====================================================================
-- PARTNERI 3) PRENOS – iz partneri_stari u partneri.
-- Pokreni posle partneri_2_provjera.sql.
-- Šifre se dopunjuju nulama na 5 mjesta (101 -> 00101), kao u partneri_unos.
-- Preskaču se partneri čija šifra već postoji.
-- Svi idu kao 'kupac_dobavljac' (stara tabela to nije razlikovala).
-- Matični broj nema svoju kolonu – upisuje se u napomenu.
-- Stari gradovi kojih nema u šifarniku mjesta prvo se upisuju u mjesta.
-- Mjesto, poštanski broj, entitet i država prepisuju se iz šifarnika mjesta.
-- =====================================================================

USE okvir_k0001;

-- 3.1 podešavanja
-- Stare šifre koje se NE prenose. U OKVIR-u "Razni kupac" je račun bez
-- partnera, pa stari "Gotovinski račun" (1) i "Razni partneri" (100) ne trebaju.
-- Za prenos svih staviti '' (prazno).
SET @preskoci_sifre = '1,100';

-- 3.2 stanje prije prenosa
SET @prije  = (SELECT COUNT(*) FROM partneri);
SET @max_id = (SELECT COALESCE(MAX(id), 0) FROM partneri);

SET @max_mjesto = (SELECT COALESCE(MAX(id), 0) FROM mjesta);

-- 3.3 prenos
START TRANSACTION;

-- 3.3a stari gradovi kojih nema u šifarniku -> mjesta
--      (samo BiH sa poznatim entitetom; isti naziv se upisuje jednom)
INSERT INTO mjesta (naziv, postanski_broj, drzava, entitet, created_by)
SELECT g.naziv_c, MIN(g.ptt_c), 'BA', MIN(g.entitet_novi), NULL
  FROM gradovi_stari_v g
 WHERE g.mjesto_id IS NULL
   AND g.naziv_c IS NOT NULL
   AND g.drzava_novi = 'BA'
 GROUP BY g.naziv_c;

INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
SELECT NULL, 'prenos', 'mjesta', m.id, 'INSERT',
       JSON_OBJECT('naziv', m.naziv, 'postanski_broj', m.postanski_broj,
                   'drzava', m.drzava, 'entitet', m.entitet,
                   'izvor', 'prenos iz stare baze'),
       NULL
  FROM mjesta m
 WHERE m.id > @max_mjesto;

-- 3.3b partneri (mjesto se sada nalazi i za upravo upisane gradove)
INSERT INTO partneri (
  sifra, naziv, puni_naziv, tip, vrsta_lica,
  jib, pdv_broj, pdv_obveznik,
  adresa, postanski_broj, mjesto_id, mjesto, entitet, drzava,
  rok_placanja_dana, rabat_procenat, kreditni_limit,
  napomena, aktivan, created_by, updated_by
)
SELECT
  s.nova_sifra,
  COALESCE(s.naziv_c, CONCAT('PARTNER ', s.sifra_partnera)),
  NULL,
  'kupac_dobavljac',
  CASE WHEN s.jib_novi IS NULL THEN 'fizicko' ELSE 'pravno' END,
  s.jib_novi,
  s.pdv_novi,
  CASE WHEN s.pdv_novi IS NULL THEN 0 ELSE 1 END,
  s.adresa_c,
  NULLIF(m.postanski_broj, ''),
  m.id,
  m.naziv,
  m.entitet,
  COALESCE(m.drzava, 'BA'),
  LEAST(GREATEST(COALESCE(s.Valuta, 0), 0), 65535),
  0.00,
  NULL,
  CASE WHEN s.mb_c IS NOT NULL THEN CONCAT('Matični broj: ', s.mb_c) END,
  CASE WHEN COALESCE(s.aktivan, 1) = 0 THEN 0 ELSE 1 END,
  NULL, NULL
FROM partneri_stari_v s
LEFT JOIN mjesta m ON m.id = s.mjesto_id_novi
WHERE NOT FIND_IN_SET(s.sifra_partnera, @preskoci_sifre)
  AND NOT EXISTS (SELECT 1 FROM partneri p WHERE p.sifra = s.nova_sifra)
ORDER BY s.sifra_partnera;

-- audit log: jedan zapis po prenesenom partneru
INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija, novi_podaci, ip_adresa)
SELECT NULL, 'prenos', 'partneri', p.id, 'INSERT',
       JSON_OBJECT('sifra', p.sifra, 'naziv', p.naziv, 'jib', p.jib,
                   'pdv_broj', p.pdv_broj, 'mjesto_id', p.mjesto_id,
                   'izvor', 'prenos iz stare baze'),
       NULL
  FROM partneri p
 WHERE p.id > @max_id;

COMMIT;

-- 3.4 rezultat
SELECT (SELECT COUNT(*) FROM partneri_stari)                         AS u_starom,
       (SELECT COUNT(*) FROM partneri) - @prije                      AS preneseno,
       (SELECT COUNT(*) FROM partneri_stari)
         - ((SELECT COUNT(*) FROM partneri) - @prije)                AS preskoceno,
       (SELECT COUNT(*) FROM partneri
         WHERE id > @max_id AND mjesto_id IS NULL)                   AS bez_mjesta,
       (SELECT COUNT(*) FROM mjesta WHERE id > @max_mjesto)          AS novih_mjesta;

-- kad je sve provjereno, pomoćne tabele se mogu obrisati:
-- DROP VIEW partneri_stari_v;
-- DROP VIEW gradovi_stari_v;
-- DROP TABLE partneri_stari;
-- DROP TABLE gradovi_stari;
