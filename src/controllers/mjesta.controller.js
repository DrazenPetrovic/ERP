import * as MjestaService from "../services/mjesta.service.js";
import { tekst, posaljiGresku } from "../utils/validacija.js";

const ENTITETI = ["RS", "FBIH", "BD"];

export const pregled = async (req, res) => {
  try {
    res.json(await MjestaService.sifarnici(req.user.bazaKlijenta));
  } catch (err) {
    posaljiGresku(res, err, "mjesta_pregled");
  }
};

export const unos = async (req, res) => {
  const b = req.body ?? {};
  const drzava = String(b.drzava ?? "").trim().toUpperCase();
  const mjesto = {
    naziv: tekst(b.naziv, 100),
    postanskiBroj: tekst(b.postanskiBroj, 10) ?? "",
    drzava,
    entitet: drzava === "BA" ? b.entitet || null : null,
  };

  const greska =
    (!mjesto.naziv && "Naziv mjesta je obavezan.") ||
    (!/^[A-Z]{2}$/.test(mjesto.drzava) && "Izaberite državu.") ||
    (mjesto.drzava === "BA" &&
      !ENTITETI.includes(mjesto.entitet) &&
      "Za mjesto u BiH izaberite entitet.") ||
    (mjesto.postanskiBroj && !/^[0-9A-Za-z -]{1,10}$/.test(mjesto.postanskiBroj) &&
      "Neispravan poštanski broj.");

  if (greska) return res.status(400).json({ message: greska });

  try {
    const novo = await MjestaService.mjestaUnos(req.user, mjesto, req.ip);
    res.status(201).json({ success: true, mjesto: novo });
  } catch (err) {
    posaljiGresku(res, err, "mjesta_unos");
  }
};
