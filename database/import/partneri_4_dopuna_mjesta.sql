-- =====================================================================
-- PARTNERI 4) DOPUNA MJESTA – za partnere koji su već preneseni bez grada.
-- Pokreni tek kad su u gradovi_stari podaci iz stare tabele gradovi
-- i kad je pregledan korak 2.4 iz partneri_2_provjera.sql.
-- 1. stari gradovi kojih nema u šifarniku -> mjesta
-- 2. prenesenim partnerima BEZ mjesta upisuje se mjesto (veza preko šifre:
--    stara 101 = nova 00101). Partneri koji već imaju mjesto se ne diraju.
-- Smije se pokrenuti više puta.
-- =====================================================================

USE okvir_k0001;

SET @max_mjesto = (SELECT COALESCE(MAX(id), 0) FROM mjesta);

START TRANSACTION;

-- 4.1 stari gradovi kojih nema u šifarniku -> mjesta
--     (samo BiH sa poznatim entitetom; isti naziv se upisuje jednom)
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

-- 4.2 audit log za partnere (prije izmjene, da se sačuvaju stari podaci)
INSERT INTO audit_log (korisnik_id, korisnicko_ime, tabela, zapis_id, akcija,
                       stari_podaci, novi_podaci, ip_adresa)
SELECT NULL, 'prenos', 'partneri', p.id, 'UPDATE',
       JSON_OBJECT('mjesto_id', p.mjesto_id, 'mjesto', p.mjesto,
                   'postanski_broj', p.postanski_broj,
                   'entitet', p.entitet, 'drzava', p.drzava),
       JSON_OBJECT('mjesto_id', m.id, 'mjesto', m.naziv,
                   'postanski_broj', NULLIF(m.postanski_broj, ''),
                   'entitet', m.entitet, 'drzava', m.drzava,
                   'izvor', 'dopuna mjesta iz stare baze'),
       NULL
  FROM partneri p
  JOIN partneri_stari_v s ON s.nova_sifra = p.sifra
  JOIN mjesta m           ON m.id = s.mjesto_id_novi
 WHERE p.mjesto_id IS NULL
   AND p.deleted_at IS NULL;

-- 4.3 upis mjesta kod partnera
UPDATE partneri p
  JOIN partneri_stari_v s ON s.nova_sifra = p.sifra
  JOIN mjesta m           ON m.id = s.mjesto_id_novi
   SET p.mjesto_id      = m.id,
       p.mjesto         = m.naziv,
       p.postanski_broj = NULLIF(m.postanski_broj, ''),
       p.entitet        = m.entitet,
       p.drzava         = m.drzava
 WHERE p.mjesto_id IS NULL
   AND p.deleted_at IS NULL;

COMMIT;

-- 4.4 rezultat
SELECT (SELECT COUNT(*) FROM mjesta WHERE id > @max_mjesto)          AS novih_mjesta,
       (SELECT COUNT(*) FROM partneri p
          JOIN partneri_stari_v s ON s.nova_sifra = p.sifra
         WHERE p.mjesto_id IS NOT NULL)                              AS preneseni_sa_mjestom,
       (SELECT COUNT(*) FROM partneri p
          JOIN partneri_stari_v s ON s.nova_sifra = p.sifra
         WHERE p.mjesto_id IS NULL AND p.deleted_at IS NULL)         AS preneseni_bez_mjesta;

-- 4.5 ko je ostao bez mjesta (bira se ručno u formi partnera)
SELECT p.sifra, p.naziv, s.sifra_grada, s.naziv_grada
  FROM partneri p
  JOIN partneri_stari_v s ON s.nova_sifra = p.sifra
 WHERE p.mjesto_id IS NULL AND p.deleted_at IS NULL
 ORDER BY p.sifra;
