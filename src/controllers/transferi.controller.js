import * as TransferiService from "../services/transferi.service.js";
import {
  tekst,
  id,
  broj,
  KOLICINA_REGEX,
  DATUM_REGEX,
  PREGLED_LIMIT,
  limitPregleda,
  posaljiGresku,
} from "../utils/validacija.js";

const MAX_STAVKI = 500;

// Transfer VP -> MP traži obje vrste prodaje (stari tokeni – dozvoljeno)
const imaObje = (user) => user.imaVeleprodaju !== false && user.imaMaloprodaju !== false;

const datum = (v) => {
  const s = String(v ?? "").trim();
  return DATUM_REGEX.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

const decimalni = (v) => broj(v) || "0";

export const artikli = async (req, res) => {
  const vp = id(req.query.vpMagacinId);
  const mp = id(req.query.mpMagacinId);
  if (!vp || !mp) return res.status(400).json({ message: "Nedostaje VP ili MP magacin." });
  const limit = limitPregleda(req.query);
  try {
    const rows = await TransferiService.transferiArtikli(
      req.user.bazaKlijenta,
      vp,
      mp,
      tekst(req.query.pretraga, 100),
      limit + 1,
    );
    res.json({ artikli: rows.slice(0, limit), imaJos: rows.length > limit });
  } catch (err) {
    posaljiGresku(res, err, "transferi_artikli");
  }
};

export const pregled = async (req, res) => {
  const q = req.query;
  const f = {
    datumOd: q.datumOd ? datum(q.datumOd) : null,
    datumDo: q.datumDo ? datum(q.datumDo) : null,
    limit: PREGLED_LIMIT + 1,
  };
  if ((q.datumOd && !f.datumOd) || (q.datumDo && !f.datumDo)) {
    return res.status(400).json({ message: "Neispravan datum u filteru." });
  }
  try {
    const rows = await TransferiService.transferiPregled(req.user.bazaKlijenta, f);
    res.json({ transferi: rows.slice(0, PREGLED_LIMIT), imaJos: rows.length > PREGLED_LIMIT });
  } catch (err) {
    posaljiGresku(res, err, "transferi_pregled");
  }
};

export const detalji = async (req, res) => {
  const transferId = id(req.params.id);
  if (!transferId) return res.status(400).json({ message: "Neispravan transfer." });
  try {
    const d = await TransferiService.transferiDetalji(req.user.bazaKlijenta, transferId);
    if (!d) return res.status(404).json({ message: "Transfer ne postoji." });
    res.json(d);
  } catch (err) {
    posaljiGresku(res, err, "transferi_detalji");
  }
};

export const unos = async (req, res) => {
  if (!imaObje(req.user)) {
    return res.status(403).json({ message: "Transfer traži uključenu i veleprodaju i maloprodaju." });
  }
  const b = req.body ?? {};
  const podaci = {
    iz_magacin_id: id(b.izMagacinId),
    u_magacin_id: id(b.uMagacinId),
    datum: datum(b.datum),
    napomena: tekst(b.napomena, 500),
    stavke: [],
  };
  const stavke = Array.isArray(b.stavke) ? b.stavke : [];

  let greska =
    ((!podaci.iz_magacin_id || !podaci.u_magacin_id) && "Nedostaje VP ili MP magacin.") ||
    (!podaci.datum && "Unesite datum transfera.") ||
    (stavke.length === 0 && "Transfer nema stavki.") ||
    (stavke.length > MAX_STAVKI && `Transfer može imati najviše ${MAX_STAVKI} stavki.`);

  if (!greska) {
    const artikli = new Set();
    for (const [i, s] of stavke.entries()) {
      // MPC se ne šalje – procedura je računa kao VPC + PDV
      const st = {
        artikal_id: id(s?.artikalId),
        kolicina: decimalni(s?.kolicina),
      };
      const p = `Stavka ${i + 1}: `;
      greska =
        (!st.artikal_id && `${p}izaberite artikal.`) ||
        ((!KOLICINA_REGEX.test(st.kolicina) || Number(st.kolicina) <= 0) &&
          `${p}količina mora biti veća od 0 (najviše 3 decimale).`) ||
        (artikli.has(st.artikal_id) && `${p}artikal je već na transferu.`);
      if (greska) break;
      artikli.add(st.artikal_id);
      podaci.stavke.push(st);
    }
  }

  if (greska) return res.status(400).json({ message: greska });

  try {
    const t = await TransferiService.transferiUnos(req.user, podaci, req.ip);
    res.status(201).json({ success: true, transfer: t });
  } catch (err) {
    posaljiGresku(res, err, "transferi_unos");
  }
};

export const storno = async (req, res) => {
  const transferId = id(req.params.id);
  if (!transferId) return res.status(400).json({ message: "Neispravan transfer." });
  try {
    const s = await TransferiService.transferiStorno(req.user, transferId, req.ip);
    res.json({ success: true, storno: s });
  } catch (err) {
    posaljiGresku(res, err, "transferi_storno");
  }
};
