import * as ServisiService from "../services/servisi.service.js";
import {
  tekst,
  id,
  broj,
  IZNOS_REGEX,
  DATUM_REGEX,
  PREGLED_LIMIT,
  posaljiGresku,
} from "../utils/validacija.js";

const VRSTE_UREDJAJA = ["telefon", "tablet", "sat", "racunar", "ostalo"];
const ISHODI = ["popravljen", "nije_popravljen"];
const STATUSI = ["otvoren", "zatvoren"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const datum = (v) => {
  const s = String(v ?? "").trim();
  return DATUM_REGEX.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

// Prazno = null; inače mora biti ispravan iznos (vraća se i znak greške)
const iznos = (v) => {
  const s = broj(v);
  if (!s) return { v: null, ok: true };
  return { v: s, ok: IZNOS_REGEX.test(s) };
};

export const pregled = async (req, res) => {
  const q = req.query;
  const f = {
    status: STATUSI.includes(q.status) ? q.status : null,
    pretraga: tekst(q.pretraga, 100),
    datumOd: q.datumOd ? datum(q.datumOd) : null,
    datumDo: q.datumDo ? datum(q.datumDo) : null,
    limit: PREGLED_LIMIT + 1,
  };
  if ((q.datumOd && !f.datumOd) || (q.datumDo && !f.datumDo)) {
    return res.status(400).json({ message: "Neispravan datum u filteru." });
  }
  try {
    const rows = await ServisiService.servisiPregled(req.user.bazaKlijenta, f);
    res.json({ servisi: rows.slice(0, PREGLED_LIMIT), imaJos: rows.length > PREGLED_LIMIT });
  } catch (err) {
    posaljiGresku(res, err, "servisi_pregled");
  }
};

export const detalji = async (req, res) => {
  const servisId = id(req.params.id);
  if (!servisId) return res.status(400).json({ message: "Neispravan servisni nalog." });
  try {
    const s = await ServisiService.servisiDetalji(req.user.bazaKlijenta, servisId);
    if (!s) return res.status(404).json({ message: "Servisni nalog ne postoji." });
    res.json({ servis: s });
  } catch (err) {
    posaljiGresku(res, err, "servisi_detalji");
  }
};

export const unos = async (req, res) => {
  const b = req.body ?? {};
  const procjena = iznos(b.procjenaCijene);
  const s = {
    datum: datum(b.datum),
    kupacIme: tekst(b.kupacIme, 150),
    kupacTelefon: tekst(b.kupacTelefon, 50),
    kupacEmail: tekst(b.kupacEmail, 150),
    vrstaUredjaja: b.vrstaUredjaja,
    marka: tekst(b.marka, 60),
    model: tekst(b.model, 100),
    imei: tekst(b.imei, 30),
    oprema: tekst(b.oprema, 300),
    stanjeUredjaja: tekst(b.stanjeUredjaja, 500),
    opisKvara: tekst(b.opisKvara, 2000),
    procjenaCijene: procjena.v,
    rokZavrsetka: b.rokZavrsetka ? datum(b.rokZavrsetka) : null,
    napomena: tekst(b.napomena, 500),
  };

  const greska =
    (!s.datum && "Unesite datum prijema.") ||
    (!s.kupacIme && "Ime kupca je obavezno.") ||
    (!s.kupacTelefon && "Telefon kupca je obavezan.") ||
    (s.kupacEmail && !EMAIL_REGEX.test(s.kupacEmail) && "Neispravna email adresa.") ||
    (!VRSTE_UREDJAJA.includes(s.vrstaUredjaja) && "Neispravna vrsta uređaja.") ||
    (!s.marka && "Marka uređaja je obavezna.") ||
    (!s.opisKvara && "Opis kvara je obavezan.") ||
    (!procjena.ok && "Procjena cijene mora biti pozitivan iznos (najviše 2 decimale).") ||
    (b.rokZavrsetka && !s.rokZavrsetka && "Neispravan rok završetka.") ||
    (s.rokZavrsetka && s.rokZavrsetka < s.datum &&
      "Rok završetka ne može biti prije datuma prijema.");

  if (greska) return res.status(400).json({ message: greska });

  try {
    const novi = await ServisiService.servisiUnos(req.user, s, req.ip);
    res.status(201).json({ success: true, servis: novi });
  } catch (err) {
    posaljiGresku(res, err, "servisi_unos");
  }
};

export const zatvaranje = async (req, res) => {
  const servisId = id(req.params.id);
  if (!servisId) return res.status(400).json({ message: "Neispravan servisni nalog." });
  const b = req.body ?? {};
  const cijena = iznos(b.cijenaUsluge);
  const z = {
    datum: datum(b.datum),
    ishod: b.ishod,
    izvrseniRadovi: tekst(b.izvrseniRadovi, 2000),
    ugradjeniDijelovi: tekst(b.ugradjeniDijelovi, 1000),
    cijenaUsluge: cijena.v,
    napomena: tekst(b.napomena, 500),
  };

  const greska =
    (!z.datum && "Unesite datum zatvaranja.") ||
    (!ISHODI.includes(z.ishod) && "Izaberite ishod servisa.") ||
    (!z.izvrseniRadovi && "Upišite šta je urađeno.") ||
    (!cijena.ok && "Cijena mora biti pozitivan iznos (najviše 2 decimale).");

  if (greska) return res.status(400).json({ message: greska });

  try {
    await ServisiService.servisiZatvaranje(req.user, servisId, z, req.ip);
    res.json({ success: true });
  } catch (err) {
    posaljiGresku(res, err, "servisi_zatvaranje");
  }
};
