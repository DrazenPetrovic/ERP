import * as PocetnaStanjaService from "../services/pocetnaStanja.service.js";
import { magacinDozvoljen } from "./magacini.controller.js";
import { tekst, id, posaljiGresku } from "../utils/validacija.js";

const godina = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
};

// GET /api/pocetna-stanja?godina=2026&magacinId=1&pretraga=... (bez magacinId = oba)
export const pregled = async (req, res) => {
  const q = req.query;
  const filteri = {
    godina: godina(q.godina),
    magacinId: q.magacinId ? id(q.magacinId) : null,
    pretraga: tekst(q.pretraga, 100),
  };
  if (!filteri.godina) return res.status(400).json({ message: "Neispravna godina." });
  if (q.magacinId && !filteri.magacinId) {
    return res.status(400).json({ message: "Neispravan magacin." });
  }

  try {
    const rows = await PocetnaStanjaService.pocetnaStanjaPregled(req.user.bazaKlijenta, filteri);
    res.json({
      stavke: rows.filter((r) => magacinDozvoljen(req.user, r.magacin_vrsta)),
    });
  } catch (err) {
    posaljiGresku(res, err, "pocetna_stanja_pregled");
  }
};
