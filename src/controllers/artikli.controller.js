import * as ArtikliService from "../services/artikli.service.js";
import {
  tekst,
  id,
  broj,
  KOLICINA_REGEX,
  limitPregleda,
  posaljiGresku,
} from "../utils/validacija.js";

// Vrste artikala – fiksni brojevi iz šifarnika vrste_artikala (migracija 008)
export const VRSTE = { ROBA: 1, SIROVINA: 2, USLUGA: 3 };
const VRSTE_ID = Object.values(VRSTE);
const vrstaId = (v) => {
  const n = Number(v);
  return VRSTE_ID.includes(n) ? n : null;
};

export const sifarnici = async (req, res) => {
  try {
    res.json(await ArtikliService.sifarnici(req.user.bazaKlijenta));
  } catch (err) {
    posaljiGresku(res, err, "artikli sifarnici");
  }
};

export const pregled = async (req, res) => {
  const q = req.query;
  const limit = limitPregleda(q);
  const filteri = {
    pretraga: tekst(q.pretraga, 100),
    grupaId: q.grupaId ? id(q.grupaId) : null,
    vrstaId: q.vrstaId ? vrstaId(q.vrstaId) : null,
    samoAktivni: q.aktivni !== "0",
    limit: limit + 1,
  };
  if (q.grupaId && !filteri.grupaId) {
    return res.status(400).json({ message: "Neispravna grupa artikala." });
  }
  if (q.vrstaId && !filteri.vrstaId) {
    return res.status(400).json({ message: "Neispravna vrsta artikla." });
  }

  try {
    const rows = await ArtikliService.artikliPregled(req.user.bazaKlijenta, filteri);
    res.json({
      artikli: rows.slice(0, limit),
      imaJos: rows.length > limit,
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
    vrstaId: vrstaId(b.vrstaId),
    grupaId: b.grupaId ? id(b.grupaId) : null,
    minZaliha,
    opis: tekst(b.opis, 2000),
  };

  const greska =
    (!artikal.naziv && "Naziv artikla je obavezan.") ||
    (!artikal.vrstaId && "Izaberite vrstu artikla.") ||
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
