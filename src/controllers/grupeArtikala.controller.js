import * as GrupeService from "../services/grupeArtikala.service.js";
import { tekst, id, posaljiGresku } from "../utils/validacija.js";

const SIFRA_REGEX = /^[0-9A-Za-z._-]{1,20}$/;

// GET /api/grupe-artikala?sve=1 – sve grupe (i neaktivne), inače samo aktivne
export const pregled = async (req, res) => {
  try {
    const grupe = await GrupeService.grupePregled(req.user.bazaKlijenta, req.query.sve !== "1");
    res.json({ grupe });
  } catch (err) {
    posaljiGresku(res, err, "grupe_artikala_pregled");
  }
};

const procitaj = (b) => ({
  sifra: tekst(b.sifra, 20),
  naziv: tekst(b.naziv, 150),
  nadredjenaId: b.nadredjenaId ? id(b.nadredjenaId) : null,
  aktivna: b.aktivna !== false,
});

const provjeri = (b, g, sifraObavezna) =>
  (!g.naziv && "Naziv grupe je obavezan.") ||
  (sifraObavezna && !g.sifra && "Šifra grupe je obavezna.") ||
  (g.sifra && !SIFRA_REGEX.test(g.sifra) &&
    "Šifra grupe: do 20 znakova (slova, cifre, tačka, crtica).") ||
  (b.nadredjenaId && !g.nadredjenaId && "Neispravna nadređena grupa.") ||
  null;

export const unos = async (req, res) => {
  const b = req.body ?? {};
  const g = procitaj(b);
  const greska = provjeri(b, g, false);
  if (greska) return res.status(400).json({ message: greska });

  try {
    const grupa = await GrupeService.grupeUnos(req.user, g, req.ip);
    res.status(201).json({ success: true, grupa });
  } catch (err) {
    posaljiGresku(res, err, "grupe_artikala_unos");
  }
};

export const izmjena = async (req, res) => {
  const grupaId = id(req.params.id);
  if (!grupaId) return res.status(400).json({ message: "Neispravna grupa." });
  const b = req.body ?? {};
  const g = procitaj(b);
  const greska =
    provjeri(b, g, true) ||
    (g.nadredjenaId === grupaId && "Grupa ne može biti sama sebi nadređena.");
  if (greska) return res.status(400).json({ message: greska });

  try {
    const grupa = await GrupeService.grupeIzmjena(req.user, grupaId, g, req.ip);
    res.json({ success: true, grupa });
  } catch (err) {
    posaljiGresku(res, err, "grupe_artikala_izmjena");
  }
};

export const brisanje = async (req, res) => {
  const grupaId = id(req.params.id);
  if (!grupaId) return res.status(400).json({ message: "Neispravna grupa." });

  try {
    await GrupeService.grupeBrisanje(req.user, grupaId, req.ip);
    res.json({ success: true });
  } catch (err) {
    posaljiGresku(res, err, "grupe_artikala_brisanje");
  }
};
