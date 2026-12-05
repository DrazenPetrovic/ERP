-- =====================================================================
-- OKVIR – baza klijenta (okvir_kNNNN), migracija 001
-- Partneri, artikli i šifarnici koji im trebaju.
--
-- Pokreće se u Workbench-u, za svakog klijenta posebno.
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
--
-- Svi datumi su u UTC. Novac DECIMAL(15,2), cijene po jedinici DECIMAL(15,4),
-- količine DECIMAL(15,3). Ništa se ne briše fizički – koristi se deleted_at.
-- created_by / updated_by = id korisnika iz okvir_master.korisnici.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS okvir_k0001
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE okvir_k0001;

CREATE TABLE IF NOT EXISTS schema_migracije (
  verzija       INT UNSIGNED  NOT NULL,
  naziv         VARCHAR(150)  NOT NULL,
  primijenjeno  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (verzija)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Audit log: ko, kada i šta je promijenio (pravilo 8)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  korisnik_id      INT UNSIGNED    NULL,
  korisnicko_ime   VARCHAR(50)     NULL,
  tabela           VARCHAR(64)     NOT NULL,
  zapis_id         BIGINT UNSIGNED NOT NULL,
  akcija           ENUM('INSERT','UPDATE','DELETE','RESTORE') NOT NULL,
  stari_podaci     JSON            NULL,
  novi_podaci      JSON            NULL,
  ip_adresa        VARCHAR(45)     NULL,
  vrijeme          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_audit_zapis (tabela, zapis_id),
  KEY ix_audit_vrijeme (vrijeme)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Jedinice mjere
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jedinice_mjere (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  oznaka       VARCHAR(10)   NOT NULL,          -- kom, kg, l ...
  naziv        VARCHAR(50)   NOT NULL,
  decimalna    TINYINT(1)    NOT NULL DEFAULT 0, -- 1 = dozvoljena količina sa decimalama
  aktivna      TINYINT(1)    NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_jm_oznaka (oznaka)
) ENGINE=InnoDB;

INSERT IGNORE INTO jedinice_mjere (oznaka, naziv, decimalna) VALUES
  ('kom', 'Komad',          0),
  ('kg',  'Kilogram',       1),
  ('g',   'Gram',           1),
  ('l',   'Litar',          1),
  ('m',   'Metar',          1),
  ('m2',  'Kvadratni metar',1),
  ('m3',  'Kubni metar',    1),
  ('pak', 'Paket',          0),
  ('h',   'Sat',            1);

-- ---------------------------------------------------------------------
-- Poreske stope (PDV u BiH je jedinstven: 17%)
-- fiskalna_oznaka = poreska oznaka koja se šalje fiskalnom uređaju.
-- PROVJERITI oznake sa uputstvom fiskalnog uređaja koji klijent koristi.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS poreske_stope (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  naziv            VARCHAR(100)  NOT NULL,
  stopa            DECIMAL(5,2)  NOT NULL,       -- procenat, npr. 17.00
  fiskalna_oznaka  CHAR(1)       NOT NULL,
  aktivna          TINYINT(1)    NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ps_fiskalna_oznaka (fiskalna_oznaka)
) ENGINE=InnoDB;

INSERT IGNORE INTO poreske_stope (naziv, stopa, fiskalna_oznaka) VALUES
  ('PDV 17%',                17.00, 'E'),
  ('Oslobođeno PDV-a',        0.00, 'K'),
  ('Nije u sistemu PDV-a',    0.00, 'A');

-- ---------------------------------------------------------------------
-- Grupe artikala (mogu biti ugniježđene)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS grupe_artikala (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  sifra           VARCHAR(20)   NOT NULL,
  naziv           VARCHAR(150)  NOT NULL,
  nadredjena_id   INT UNSIGNED  NULL,
  aktivna         TINYINT(1)    NOT NULL DEFAULT 1,
  created_by      INT UNSIGNED  NULL,
  updated_by      INT UNSIGNED  NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at      DATETIME      NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ga_sifra (sifra),
  KEY ix_ga_nadredjena (nadredjena_id),
  CONSTRAINT fk_ga_nadredjena
    FOREIGN KEY (nadredjena_id) REFERENCES grupe_artikala (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Partneri (kupci i dobavljači)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS partneri (
  id                  INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  sifra               VARCHAR(20)    NOT NULL,
  naziv               VARCHAR(200)   NOT NULL,       -- kratki naziv za liste i pretragu
  puni_naziv          VARCHAR(300)   NULL,           -- puni pravni naziv za dokumente
  tip                 ENUM('kupac','dobavljac','kupac_dobavljac')
                                     NOT NULL DEFAULT 'kupac',
  vrsta_lica          ENUM('pravno','fizicko')
                                     NOT NULL DEFAULT 'pravno',
  jib                 VARCHAR(13)    NULL,           -- JIB (13 cifara)
  pdv_broj            VARCHAR(12)    NULL,           -- PDV broj (12 cifara)
  pdv_obveznik        TINYINT(1)     NOT NULL DEFAULT 1,
  adresa              VARCHAR(200)   NULL,
  postanski_broj      VARCHAR(10)    NULL,
  mjesto              VARCHAR(100)   NULL,
  entitet             ENUM('RS','FBIH','BD') NULL,   -- NULL = inostranstvo
  drzava              CHAR(2)        NOT NULL DEFAULT 'BA', -- ISO oznaka
  telefon             VARCHAR(50)    NULL,
  email               VARCHAR(150)   NULL,
  kontakt_osoba       VARCHAR(150)   NULL,
  ziro_racun          VARCHAR(30)    NULL,
  banka               VARCHAR(100)   NULL,
  rok_placanja_dana   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  rabat_procenat      DECIMAL(5,2)   NOT NULL DEFAULT 0.00,
  kreditni_limit      DECIMAL(15,2)  NULL,           -- NULL = bez limita
  napomena            TEXT           NULL,
  aktivan             TINYINT(1)     NOT NULL DEFAULT 1,
  created_by          INT UNSIGNED   NULL,
  updated_by          INT UNSIGNED   NULL,
  created_at          DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at          DATETIME       NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_partneri_sifra (sifra),
  KEY ix_partneri_naziv (naziv),
  KEY ix_partneri_jib (jib),          -- nije UNIQUE: ista firma može imati više poslovnica
  KEY ix_partneri_tip_aktivan (tip, aktivan)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Artikli (roba, usluge, proizvodi)
-- Veleprodajna cijena je BEZ PDV-a, maloprodajna SA PDV-om.
-- Stanje zaliha se NE drži ovdje – računa se iz magacinskih dokumenata.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS artikli (
  id                    INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  sifra                 VARCHAR(30)    NOT NULL,
  barkod                VARCHAR(50)    NULL,
  naziv                 VARCHAR(200)   NOT NULL,
  opis                  TEXT           NULL,
  tip                   ENUM('roba','usluga','proizvod','materijal')
                                       NOT NULL DEFAULT 'roba',
  jedinica_mjere_id     INT UNSIGNED   NOT NULL,
  grupa_id              INT UNSIGNED   NULL,
  poreska_stopa_id      INT UNSIGNED   NOT NULL,
  dobavljac_id          INT UNSIGNED   NULL,         -- glavni dobavljač
  nabavna_cijena        DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  veleprodajna_cijena   DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  maloprodajna_cijena   DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  min_zaliha            DECIMAL(15,3)  NULL,
  aktivan               TINYINT(1)     NOT NULL DEFAULT 1,
  created_by            INT UNSIGNED   NULL,
  updated_by            INT UNSIGNED   NULL,
  created_at            DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at            DATETIME       NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_artikli_sifra (sifra),
  UNIQUE KEY uq_artikli_barkod (barkod),   -- više NULL vrijednosti je dozvoljeno
  KEY ix_artikli_naziv (naziv),
  KEY ix_artikli_grupa (grupa_id),
  KEY ix_artikli_tip_aktivan (tip, aktivan),
  CONSTRAINT fk_artikli_jm
    FOREIGN KEY (jedinica_mjere_id) REFERENCES jedinice_mjere (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_artikli_grupa
    FOREIGN KEY (grupa_id) REFERENCES grupe_artikala (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_artikli_poreska_stopa
    FOREIGN KEY (poreska_stopa_id) REFERENCES poreske_stope (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_artikli_dobavljac
    FOREIGN KEY (dobavljac_id) REFERENCES partneri (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (1, 'partneri_artikli');
