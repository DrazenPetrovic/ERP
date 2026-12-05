-- =====================================================================
-- OKVIR – centralna (master) baza
-- Migracija 001: osnovne tabele
--
-- Pokrenuti kao MySQL root (ili korisnik sa pravom CREATE).
-- Baza drži SAMO: spisak klijenata, korisnike za prijavu i log prijava.
-- Poslovni podaci (fakture, artikli...) idu u bazu klijenta okvir_kNNNN.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS okvir_master
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE okvir_master;

-- ---------------------------------------------------------------------
-- Evidencija primijenjenih migracija
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_migracije (
  verzija       INT UNSIGNED  NOT NULL,
  naziv         VARCHAR(150)  NOT NULL,
  primijenjeno  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (verzija)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Klijenti (firme kojima se daje usluga)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS klijenti (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  sifra           VARCHAR(10)   NOT NULL,              -- npr. k0001
  naziv           VARCHAR(200)  NOT NULL,
  jib             VARCHAR(20)   NULL,                  -- JIB / PIB
  pdv_broj        VARCHAR(20)   NULL,
  adresa          VARCHAR(200)  NULL,
  grad            VARCHAR(100)  NULL,
  telefon         VARCHAR(50)   NULL,
  email           VARCHAR(150)  NULL,
  kontakt_osoba   VARCHAR(150)  NULL,
  naziv_baze      VARCHAR(64)   NOT NULL,              -- npr. okvir_k0001
  pretplata_do    DATE          NULL,                  -- NULL = bez ograničenja
  aktivan         TINYINT(1)    NOT NULL DEFAULT 1,
  napomena        TEXT          NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_klijenti_sifra (sifra),
  UNIQUE KEY uq_klijenti_naziv_baze (naziv_baze),
  KEY ix_klijenti_aktivan (aktivan)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Korisnici (osobe koje se prijavljuju; svaki pripada jednom klijentu)
-- Korisničko ime je jedinstveno u CIJELOM sistemu, jer se na login
-- strani ne bira firma.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS korisnici (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  klijent_id       INT UNSIGNED  NOT NULL,
  korisnicko_ime   VARCHAR(50)   NOT NULL,
  ime_prezime      VARCHAR(150)  NOT NULL,
  email            VARCHAR(150)  NULL,
  telefon          VARCHAR(50)   NULL,
  lozinka_hash     VARCHAR(100)  NOT NULL,             -- bcrypt, nikad čista lozinka
  uloga            ENUM('admin','knjigovodja','komercijala','magacioner','korisnik')
                                 NOT NULL DEFAULT 'korisnik',
  aktivan          TINYINT(1)    NOT NULL DEFAULT 1,
  zadnja_prijava   DATETIME      NULL,
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_korisnici_korisnicko_ime (korisnicko_ime),
  KEY ix_korisnici_klijent (klijent_id),
  CONSTRAINT fk_korisnici_klijent
    FOREIGN KEY (klijent_id) REFERENCES klijenti (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Log prijava (uspješnih i neuspješnih) – sigurnost i podrška
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS prijave_log (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  korisnik_id      INT UNSIGNED    NULL,               -- NULL ako korisnik ne postoji
  korisnicko_ime   VARCHAR(50)     NOT NULL,
  ip_adresa        VARCHAR(45)     NULL,               -- 45 = dovoljno i za IPv6
  user_agent       VARCHAR(255)    NULL,
  uspjesno         TINYINT(1)      NOT NULL,
  vrijeme          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_prijave_korisnik (korisnik_id, vrijeme),
  KEY ix_prijave_vrijeme (vrijeme)
) ENGINE=InnoDB;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (1, 'master_osnova');
