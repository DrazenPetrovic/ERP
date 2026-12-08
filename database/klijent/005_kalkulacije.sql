-- =====================================================================
-- OKVIR – baza klijenta (okvir_kNNNN), migracija 005  (PRIJEDLOG)
-- Kalkulacije (ulaz robe od dobavljača) sa zavisnim troškovima.
-- Dvije vrste: VP (ulazi u veleprodajni magacin) i MP (u maloprodajni).
-- Lager VP i lager MP su odvojeni jer se zalihe vode po magacinu.
--
-- Rađeno po uzoru na KANCELARIJA_WEB (erp.kalkulacija_unos_podataka),
-- uz razlike:
--   * zavisni troškovi su u svojim tabelama, ne kao red 'ZT' u zaglavlju
--   * svi iznosi su DECIMAL (nema VARCHAR/FLOAT)
--   * storno je poseban dokument koji pokazuje na original (ništa se ne briše)
--   * stavka pamti stanje i cijene PRIJE kalkulacije, da storno može tačno
--     vratiti prosječnu nabavnu cijenu
--
-- Novac DECIMAL(15,2), cijene po jedinici DECIMAL(15,4), količine
-- DECIMAL(15,3), procenti DECIMAL(5,2).
-- Prije pokretanja promijeniti okvir_k0001 u bazu tog klijenta.
-- =====================================================================

USE okvir_k0001;

-- ---------------------------------------------------------------------
-- Magacini (kalkulacija uvijek ulazi u jedan magacin)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS magacini (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  sifra        VARCHAR(20)   NOT NULL,
  naziv        VARCHAR(150)  NOT NULL,
  vrsta        ENUM('veleprodaja','maloprodaja') NOT NULL DEFAULT 'veleprodaja',
  aktivan      TINYINT(1)    NOT NULL DEFAULT 1,
  created_by   INT UNSIGNED  NULL,
  updated_by   INT UNSIGNED  NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   DATETIME      NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_magacini_sifra (sifra)
) ENGINE=InnoDB;

INSERT IGNORE INTO magacini (sifra, naziv, vrsta) VALUES
  ('VP1', 'Veleprodajni magacin',  'veleprodaja'),
  ('MP1', 'Maloprodajni magacin',  'maloprodaja');

-- ---------------------------------------------------------------------
-- Zalihe: trenutno stanje i prosječna (ponderisana) nabavna cijena
-- po magacinu. Mijenjaju je ISKLJUČIVO procedure dokumenata
-- (kalkulacija, račun, otpremnica, storno...) u istoj transakciji.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS zalihe (
  magacin_id          INT UNSIGNED   NOT NULL,
  artikal_id          INT UNSIGNED   NOT NULL,
  kolicina            DECIMAL(15,3)  NOT NULL DEFAULT 0.000,
  prosjecna_nabavna   DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  updated_at          DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (magacin_id, artikal_id),
  KEY ix_zalihe_artikal (artikal_id),
  CONSTRAINT fk_zalihe_magacin FOREIGN KEY (magacin_id) REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_zalihe_artikal FOREIGN KEY (artikal_id) REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Vrste zavisnih troškova (prevoz, carina, špedicija...)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vrste_troskova (
  id        INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  naziv     VARCHAR(100)  NOT NULL,
  aktivna   TINYINT(1)    NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vrste_troskova_naziv (naziv)
) ENGINE=InnoDB;

INSERT IGNORE INTO vrste_troskova (naziv) VALUES
  ('Prevoz'), ('Carina'), ('Špedicija'), ('Osiguranje'),
  ('Veterinarski pregled'), ('Takse');

-- ---------------------------------------------------------------------
-- Kalkulacije – zaglavlje (faktura dobavljača za robu)
-- Iznosi su zbirovi stavki/troškova, upisuje ih procedura (ne frontend).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kalkulacije (
  id                   INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  godina               SMALLINT UNSIGNED NOT NULL,
  vrsta_kalkulacije    ENUM('VP','MP') NOT NULL,      -- VP ulazi u VP magacin, MP u MP magacin
  broj                 INT UNSIGNED   NOT NULL,       -- redni broj u godini, posebno za VP i MP
  magacin_id           INT UNSIGNED   NOT NULL,
  dobavljac_id         INT UNSIGNED   NOT NULL,
  vrsta                ENUM('roba','sirovina') NOT NULL DEFAULT 'roba',
  broj_fakture         VARCHAR(50)    NOT NULL,       -- broj računa dobavljača
  datum_fakture        DATE           NOT NULL,
  datum_kalkulacije    DATE           NOT NULL,
  datum_valute         DATE           NOT NULL,
  ino_dobavljac        TINYINT(1)     NOT NULL DEFAULT 0,
  u_sistemu_pdv        TINYINT(1)     NOT NULL DEFAULT 1, -- dobavljač u sistemu PDV-a
  tip_dokumenta_kuf    CHAR(2)        NOT NULL DEFAULT '01',
  kuf_broj             INT UNSIGNED   NULL,           -- redni broj u KUF-u
  -- iznosi (KM)
  iznos_bez_rabata     DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- kolicina × cijena
  iznos_rabata         DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  fakturna_vrijednost  DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- osnovica bez PDV-a
  iznos_pdv            DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  za_placanje          DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- dug prema dobavljaču
  zavisni_troskovi     DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- bez PDV-a
  nabavna_vrijednost   DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- fakturna + troškovi
  vp_vrijednost        DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  mp_vrijednost        DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  -- storno
  status               ENUM('zakljucena','stornirana') NOT NULL DEFAULT 'zakljucena',
  storno_za_id         INT UNSIGNED   NULL,  -- popunjeno na STORNO dokumentu: koju kalkulaciju stornira
  napomena             VARCHAR(500)   NULL,
  created_by           INT UNSIGNED   NULL,
  updated_by           INT UNSIGNED   NULL,
  created_at           DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_kalk_vrsta_godina_broj (vrsta_kalkulacije, godina, broj),
  KEY ix_kalk_magacin (magacin_id),
  UNIQUE KEY uq_kalk_storno (storno_za_id),          -- jedna kalkulacija se stornira samo jednom
  KEY ix_kalk_dobavljac (dobavljac_id, datum_fakture),
  KEY ix_kalk_datum (datum_kalkulacije),
  KEY ix_kalk_faktura (dobavljac_id, broj_fakture),
  CONSTRAINT fk_kalk_magacin   FOREIGN KEY (magacin_id)   REFERENCES magacini (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kalk_dobavljac FOREIGN KEY (dobavljac_id) REFERENCES partneri (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kalk_storno    FOREIGN KEY (storno_za_id) REFERENCES kalkulacije (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Stavke kalkulacije
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kalkulacije_stavke (
  id                     INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  kalkulacija_id         INT UNSIGNED   NOT NULL,
  rb                     SMALLINT UNSIGNED NOT NULL,   -- redni broj stavke
  artikal_id             INT UNSIGNED   NOT NULL,
  kolicina               DECIMAL(15,3)  NOT NULL,      -- na stornu negativna
  cijena                 DECIMAL(15,4)  NOT NULL,      -- fakturna cijena prije rabata
  rabat_procenat         DECIMAL(5,2)   NOT NULL DEFAULT 0.00,
  akcijski_rabat_procenat DECIMAL(5,2)  NOT NULL DEFAULT 0.00,
  fakturna_cijena        DECIMAL(15,4)  NOT NULL,      -- nakon rabata, bez PDV-a
  troskovi_po_jedinici   DECIMAL(15,4)  NOT NULL DEFAULT 0.0000, -- raspoređeni ZT
  nabavna_cijena         DECIMAL(15,4)  NOT NULL,      -- fakturna + troškovi ("naša ulazna")
  pdv_stopa              DECIMAL(5,2)   NOT NULL,      -- kopija stope u trenutku unosa
  vpc                    DECIMAL(15,4)  NOT NULL DEFAULT 0.0000, -- VP kalkulacija: nova VPC bez PDV-a
  mpc                    DECIMAL(15,4)  NOT NULL DEFAULT 0.0000, -- MP kalkulacija: nova MPC sa PDV-om
  -- stanje prije ove kalkulacije (za tačan storno)
  prethodna_kolicina     DECIMAL(15,3)  NOT NULL DEFAULT 0.000,
  prethodna_nabavna      DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  prethodna_vpc          DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  prethodna_mpc          DECIMAL(15,4)  NOT NULL DEFAULT 0.0000,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ks_kalk_rb (kalkulacija_id, rb),
  KEY ix_ks_artikal (artikal_id),
  CONSTRAINT fk_ks_kalk    FOREIGN KEY (kalkulacija_id) REFERENCES kalkulacije (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ks_artikal FOREIGN KEY (artikal_id) REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Računi zavisnih troškova (jedan partner + jedan račun = jedan red)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kalkulacije_troskovi (
  id                 INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  kalkulacija_id     INT UNSIGNED   NOT NULL,
  partner_id         INT UNSIGNED   NOT NULL,        -- prevoznik, špediter...
  broj_racuna        VARCHAR(50)    NOT NULL,
  datum_racuna       DATE           NOT NULL,
  tip_dokumenta_kuf  CHAR(2)        NOT NULL DEFAULT '01',
  kuf_broj           INT UNSIGNED   NULL,
  iznos              DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- bez PDV-a
  iznos_pdv          DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  za_placanje        DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  PRIMARY KEY (id),
  KEY ix_kt_kalk (kalkulacija_id),
  KEY ix_kt_partner (partner_id, datum_racuna),
  CONSTRAINT fk_kt_kalk    FOREIGN KEY (kalkulacija_id) REFERENCES kalkulacije (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kt_partner FOREIGN KEY (partner_id) REFERENCES partneri (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Stavke računa zavisnih troškova
-- artikal_id NULL = trošak se dijeli na sve stavke srazmjerno fakturnoj
-- vrijednosti; popunjen = cijeli trošak ide samo na taj artikal.
-- samo_pdv = 1 (UIO): iznos je 0, uplaćeni PDV je u iznos_pdv.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kalkulacije_troskovi_stavke (
  id                 INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  trosak_id          INT UNSIGNED   NOT NULL,
  vrsta_troska_id    INT UNSIGNED   NOT NULL,
  artikal_id         INT UNSIGNED   NULL,
  napomena           VARCHAR(255)   NULL,
  obracun_pdv        ENUM('bez','domaci','ino') NOT NULL DEFAULT 'domaci',
  samo_pdv           TINYINT(1)     NOT NULL DEFAULT 0,
  iznos              DECIMAL(15,2)  NOT NULL DEFAULT 0.00, -- bez PDV-a, ulazi u nabavnu
  iznos_pdv          DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  za_placanje        DECIMAL(15,2)  NOT NULL DEFAULT 0.00,
  PRIMARY KEY (id),
  KEY ix_kts_trosak (trosak_id),
  CONSTRAINT fk_kts_trosak  FOREIGN KEY (trosak_id)       REFERENCES kalkulacije_troskovi (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kts_vrsta   FOREIGN KEY (vrsta_troska_id) REFERENCES vrste_troskova (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kts_artikal FOREIGN KEY (artikal_id)      REFERENCES artikli (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

INSERT IGNORE INTO schema_migracije (verzija, naziv) VALUES (5, 'kalkulacije');
