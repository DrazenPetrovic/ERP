import * as NivelacijeService from "../services/nivelacije.service.js";
import { tekst, id, DATUM_REGEX, PREGLED_LIMIT, posaljiGresku } from "../utils/validacija.js";

const MAX_ARTIKALA = 500;

const datum = (v) => {
  const s = String(v ?? "").trim();
  return DATUM_REGEX.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

export const pregled = async (req, res) => {
  const q = req.query;
  const f = {
    datumOd: q.datumOd ? datum(q.datumOd) : null,
    datumDo: q.datumDo ? datum(q.datumDo) : null,
    pretraga: tekst(q.pretraga, 100),
    limit: PREGLED_LIMIT + 1,
  };
  if ((q.datumOd && !f.datumOd) || (q.datumDo && !f.datumDo)) {
    return res.status(400).json({ message: "Neispravan datum u filteru." });
  }
  try {
    const rows = await NivelacijeService.nivelacijePregled(req.user.bazaKlijenta, f);
    res.json({ stavke: rows.slice(0, PREGLED_LIMIT), imaJos: rows.length > PREGLED_LIMIT });
  } catch (err) {
    posaljiGresku(res, err, "nivelacije_pregled");
  }
};

/**
 * Nivelacija – usklađivanje VPC i MPC. Nove cijene računa procedura,
 * ovdje se šalje samo gdje se radi (VP/MP) i koji artikli.
 */
export const unos = async (req, res) => {
  const b = req.body ?? {};
  const artikli = Array.isArray(b.artikli) ? b.artikli.map(id) : [];
  const podaci = {
    vrsta: ["VP", "MP"].includes(b.vrsta) ? b.vrsta : null,
    vp_magacin_id: id(b.vpMagacinId),
    mp_magacin_id: id(b.mpMagacinId),
    datum: datum(b.datum),
    napomena: tekst(b.napomena, 500),
    artikli,
  };

  const greska =
    (!podaci.vrsta && "Izaberite da li se nivelacija radi u VP ili MP magacinu.") ||
    ((!podaci.vp_magacin_id || !podaci.mp_magacin_id) && "Nedostaje VP ili MP magacin.") ||
    (!podaci.datum && "Unesite datum nivelacije.") ||
    (artikli.length === 0 && "Nivelacija nema artikala.") ||
    (artikli.length > MAX_ARTIKALA && `Nivelacija može imati najviše ${MAX_ARTIKALA} artikala.`) ||
    (artikli.some((a) => !a) && "Neispravan artikal.") ||
    (new Set(artikli).size !== artikli.length && "Artikal je dva puta na nivelaciji.");

  if (greska) return res.status(400).json({ message: greska });

  try {
    const n = await NivelacijeService.nivelacijeUnos(req.user, podaci, req.ip);
    res.status(201).json({ success: true, nivelacija: n });
  } catch (err) {
    posaljiGresku(res, err, "nivelacije_unos");
  }
};
