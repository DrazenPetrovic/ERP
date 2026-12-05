-- =====================================================================
-- PRIMJER: unos prvog klijenta i njegovog administratora
--
-- 1. Napraviti hash lozinke:   npm run hash -- "lozinka-korisnika"
-- 2. Zalijepiti dobijeni hash umjesto OVDJE_HASH ispod
-- 3. Prilagoditi podatke firme i pokrenuti
--
-- Napomena: baza okvir_k0001 se kreira u sledećem koraku (skripta
-- "novi klijent"). Do tada prijava radi, ali modula još nema.
-- =====================================================================

USE okvir_master;

INSERT INTO klijenti (sifra, naziv, jib, adresa, grad, telefon, email, naziv_baze)
VALUES ('k0001', 'Test firma d.o.o.', NULL, NULL, NULL, NULL, NULL, 'okvir_k0001');

INSERT INTO korisnici (klijent_id, korisnicko_ime, ime_prezime, email, lozinka_hash, uloga)
VALUES (
  (SELECT id FROM klijenti WHERE sifra = 'k0001'),
  'admin.test',
  'Administrator Test',
  NULL,
  'OVDJE_HASH',
  'admin'
);
