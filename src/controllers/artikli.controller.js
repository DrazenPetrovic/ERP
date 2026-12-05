import * as ArtikliService from "../services/artikli.service.js";
import {
  tekst,
  id,
  broj,
  KOLICINA_REGEX,
  PREGLED_LIMIT,
  posaljiGresku,
} from "../utils/validacija.js";

const TIPOVI = ["roba", "usluga", "proizvod", "materijal"];

export const sifarnici = async (req, res) => {
  try {
    res.json(await ArtikliService.sifarnici(req.user.bazaKlijenta));
  } catch (err) {
    posaljiGresku(res, err, "artikli sifarnici");
  }
};

export const pregled = async (req, res) => {
  const q = req.query;
  const filteri = {
    pretraga: tekst(q.pretraga, 100),
    grupaId: q.grupaId ? id(q.grupaId) : null,
    tip: TIPOVI.includes(q.tip) ? q.tip : null,
    samoAktivni: q.aktivni !== "0",
    limit: PREGLED_LIMIT + 1,
  };
  if (q.grupaId && !filteri.grupaId) {
    return res.status(400).json({ message: "Neispravna grupa artikala." });
  }

  try {
    const rows = await ArtikliService.artikliPregled(req.user.bazaKlijenta, filteri);
    res.json({
      artikli: rows.slice(0, PREGLED_LIMIT),
      imaJos: rows.length > PREGLED_LIMIT,
    });
  } catch (err) {
    posaljiGresku(res, err, "artikli_pregled");
  }
};

export const unos = async (req, res) => {
  const b = req.body ?? {};

  // Šifra se dodjeljuje automatski, cijene postavlja kalkulacija
  const minZaliha = broj(b.minZaliha) || null;

  const artikal = {
    naziv: tekst(b.naziv, 200),
    jedinicaMjereId: id(b.jedinicaMjereId),
    poreskaStopaId: id(b.poreskaStopaId),
    barkod: tekst(b.barkod, 50),
    tip: b.tip,
    grupaId: b.grupaId ? id(b.grupaId) : null,
    minZaliha,
    opis: tekst(b.opis, 2000),
  };

  const greska =
    (!artikal.naziv && "Naziv artikla je obavezan.") ||
    (!TIPOVI.includes(artikal.tip) && "Neispravan tip artikla.") ||
    (!artikal.jedinicaMjereId && "Izaberite jedinicu mjere.") ||
    (!artikal.poreskaStopaId && "Izaberite poresku stopu.") ||
    (b.grupaId && !artikal.grupaId && "Neispravna grupa artikala.") ||
    (minZaliha && !KOLICINA_REGEX.test(minZaliha) &&
      "Minimalna zaliha mora biti pozitivan broj (najviše 3 decimale).");

  if (greska) return res.status(400).json({ message: greska });

  try {
    const novi = await ArtikliService.artikliUnos(req.user, artikal, req.ip);
    res.status(201).json({ success: true, artikal: novi });
  } catch (err) {
    posaljiGresku(res, err, "artikli_unos");
  }
};
