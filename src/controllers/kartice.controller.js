import * as KarticeService from "../services/kartice.service.js";
import { magacinDozvoljen } from "./magacini.controller.js";
import { id, posaljiGresku } from "../utils/validacija.js";

// GET /api/kartice/artikli/:id?godina=2026&magacinId=1 (bez magacinId = oba)
export const artikal = async (req, res) => {
  const artikalId = id(req.params.id);
  const godina = Number(req.query.godina);
  const magacinId = req.query.magacinId ? id(req.query.magacinId) : null;

  if (!artikalId) return res.status(400).json({ message: "Neispravan artikal." });
  if (!Number.isInteger(godina) || godina < 2000 || godina > 2100) {
    return res.status(400).json({ message: "Neispravna godina." });
  }
  if (req.query.magacinId && !magacinId) {
    return res.status(400).json({ message: "Neispravan magacin." });
  }

  // Magacin vrste koju klijent nema se ne prikazuje
  const dozvoljen = (r) => magacinDozvoljen(req.user, r.magacin_vrsta);

  try {
    const k = await KarticeService.karticaArtikla(
      req.user.bazaKlijenta,
      artikalId,
      godina,
      magacinId,
      dozvoljen,
    );
    if (!k) return res.status(404).json({ message: "Artikal ne postoji." });
    if (magacinId && k.zalihe.length === 0) {
      return res.status(403).json({ message: "Nemate pristup ovom magacinu." });
    }
    res.json(k);
  } catch (err) {
    posaljiGresku(res, err, "kartice_artikala_pregled");
  }
};

// GET /api/kartice/partneri/:id?godina=2026
export const partner = async (req, res) => {
  const partnerId = id(req.params.id);
  const godina = Number(req.query.godina);

  if (!partnerId) return res.status(400).json({ message: "Neispravan partner." });
  if (!Number.isInteger(godina) || godina < 2000 || godina > 2100) {
    return res.status(400).json({ message: "Neispravna godina." });
  }

  try {
    const k = await KarticeService.karticaPartnera(req.user.bazaKlijenta, partnerId, godina);
    if (!k) return res.status(404).json({ message: "Partner ne postoji." });
    res.json(k);
  } catch (err) {
    posaljiGresku(res, err, "kartice_partnera_pregled");
  }
};
