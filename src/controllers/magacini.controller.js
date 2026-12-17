import * as MagaciniService from "../services/magacini.service.js";
import { id, tekst, PREGLED_LIMIT, limitPregleda, posaljiGresku } from "../utils/validacija.js";

const FILTERI = ["svi", "na_stanju", "minus", "ispod_minimuma"];

// Polja VP/MP stanja koja se skidaju klijentu bez te vrste prodaje
const POLJA_VP = ["vp_kolicina", "vp_nabavna_vrijednost", "vp_prodajna_vrijednost", "vp_prosjecna_nabavna"];
const POLJA_MP = ["mp_kolicina", "mp_nabavna_vrijednost", "mp_prodajna_vrijednost", "mp_prosjecna_nabavna"];

// Klijent vidi samo magacine za vrstu prodaje koju ima uključenu.
// Stari tokeni nemaju ove podatke – tada je dozvoljeno.
export const magacinDozvoljen = (user, vrsta) =>
  vrsta === "veleprodaja" ? user.imaVeleprodaju !== false : user.imaMaloprodaju !== false;

export const pregled = async (req, res) => {
  try {
    const magacini = await MagaciniService.magaciniPregled(req.user.bazaKlijenta);
    res.json({ magacini: magacini.filter((m) => magacinDozvoljen(req.user, m.vrsta)) });
  } catch (err) {
    posaljiGresku(res, err, "magacini_pregled");
  }
};

export const zalihe = async (req, res) => {
  const q = req.query;
  const limit = q.svi === "1" ? limitPregleda(q) : PREGLED_LIMIT;
  const filteri = {
    pretraga: tekst(q.pretraga, 100),
    grupaId: q.grupaId ? id(q.grupaId) : null,
    filter: FILTERI.includes(q.filter) ? q.filter : "svi",
    limit: limit + 1,
  };
  const vp = magacinDozvoljen(req.user, "veleprodaja");
  const mp = magacinDozvoljen(req.user, "maloprodaja");
  try {
    const rows = await MagaciniService.zalihePregled(req.user.bazaKlijenta, filteri);
    const artikli = rows.slice(0, limit).map((r) => {
      const red = { ...r };
      if (!vp) POLJA_VP.forEach((p) => delete red[p]);
      if (!mp) POLJA_MP.forEach((p) => delete red[p]);
      return red;
    });
    res.json({ artikli, imaJos: rows.length > limit });
  } catch (err) {
    posaljiGresku(res, err, "zalihe_pregled");
  }
};
