import * as RacuniService from "../services/racuni.service.js";
import {
  tekst,
  id,
  broj,
  KOLICINA_REGEX,
  CIJENA_REGEX,
  PROCENAT_REGEX,
  DATUM_REGEX,
  PREGLED_LIMIT,
  limitPregleda,
  posaljiGresku,
} from "../utils/validacija.js";

const VRSTE = ["VP", "MP"];
const NACINI_PLACANJA = ["gotovina", "kartica", "cek", "virman", "vaucer", "ostalo"];
const NACINI_PLACANJA_VP = ["virman", "kartica", "cek"];
const MAX_STAVKI = 500;

// Klijent bez veleprodaje ne smije izdavati VP račune (i obrnuto).
const vrstaDozvoljena = (user, vrsta) =>
  vrsta === "VP" ? user.imaVeleprodaju !== false : user.imaMaloprodaju !== false;

const datum = (v) => {
  const s = String(v ?? "").trim();
  return DATUM_REGEX.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

const decimalni = (v) => broj(v) || "0";

export const artikli = async (req, res) => {
  const magacinId = id(req.query.magacinId);
  if (!magacinId) return res.status(400).json({ message: "Izaberite magacin." });
  const limit = limitPregleda(req.query);
  try {
    const rows = await RacuniService.racuniArtikli(
      req.user.bazaKlijenta,
      magacinId,
      tekst(req.query.pretraga, 100),
      limit + 1,
    );
    res.json({ artikli: rows.slice(0, limit), imaJos: rows.length > limit });
  } catch (err) {
    posaljiGresku(res, err, "racuni_artikli");
  }
};

export const pregled = async (req, res) => {
  const q = req.query;
  const filteri = {
    vrsta: VRSTE.includes(q.vrsta) ? q.vrsta : null,
    datumOd: q.datumOd ? datum(q.datumOd) : null,
    datumDo: q.datumDo ? datum(q.datumDo) : null,
    pretraga: tekst(q.pretraga, 100),
    fiskalni: q.fiskalni === "nefiskalizovani" ? "nefiskalizovani" : null,
    status: ["aktivni", "stornirani", "storno"].includes(q.status) ? q.status : null,
    limit: PREGLED_LIMIT + 1,
  };
  if ((q.datumOd && !filteri.datumOd) || (q.datumDo && !filteri.datumDo)) {
    return res.status(400).json({ message: "Neispravan datum u filteru." });
  }
  try {
    const rows = await RacuniService.racuniPregled(req.user.bazaKlijenta, filteri);
    res.json({ racuni: rows.slice(0, PREGLED_LIMIT), imaJos: rows.length > PREGLED_LIMIT });
  } catch (err) {
    posaljiGresku(res, err, "racuni_pregled");
  }
};

export const detalji = async (req, res) => {
  const racunId = id(req.params.id);
  if (!racunId) return res.status(400).json({ message: "Neispravan račun." });
  try {
    const d = await RacuniService.racuniDetalji(req.user.bazaKlijenta, racunId);
    if (!d) return res.status(404).json({ message: "Račun ne postoji." });
    res.json(d);
  } catch (err) {
    posaljiGresku(res, err, "racuni_detalji");
  }
};

// Podaci za štampu računa (A4): račun, stavke, firma klijenta i ko je fakturisao
export const stampa = async (req, res) => {
  const racunId = id(req.params.id);
  if (!racunId) return res.status(400).json({ message: "Neispravan račun." });
  try {
    const d = await RacuniService.racuniStampa(req.user, racunId);
    if (!d) return res.status(404).json({ message: "Račun ne postoji." });
    res.json(d);
  } catch (err) {
    posaljiGresku(res, err, "racuni_stampa");
  }
};

// Provjera jedne stavke; vraća [greška, stavka]
// Cijena se ne prima – procedura uzima VPC/MPC artikla. MP nema rabata.
// VP: operater šalje ILI rabat ILI osnovu (osnova ima prednost);
// donju granicu (nabavna cijena) provjerava procedura.
const provjeriStavku = (s, rb, vrsta) => {
  const jeMP = vrsta === "MP";
  const imaOsnovu = !jeMP && s?.osnova !== null && s?.osnova !== undefined && s?.osnova !== "";
  const st = {
    artikal_id: id(s?.artikalId),
    kolicina: decimalni(s?.kolicina),
    rabat: jeMP || imaOsnovu ? "0" : decimalni(s?.rabat),
    osnova: imaOsnovu ? decimalni(s.osnova) : null,
  };
  const p = `Stavka ${rb}: `;
  const greska =
    (!st.artikal_id && `${p}izaberite artikal.`) ||
    ((!KOLICINA_REGEX.test(st.kolicina) || Number(st.kolicina) <= 0) &&
      `${p}količina mora biti veća od 0 (najviše 3 decimale).`) ||
    (imaOsnovu &&
      (!CIJENA_REGEX.test(st.osnova) || Number(st.osnova) <= 0) &&
      `${p}osnova mora biti veća od 0 (najviše 4 decimale).`) ||
    ((!PROCENAT_REGEX.test(st.rabat) || Number(st.rabat) >= 100) &&
      `${p}rabat mora biti između 0 i 100 (najviše 2 decimale).`);
  return [greska || null, st];
};

export const unos = async (req, res) => {
  const b = req.body ?? {};
  const vrsta = b.vrsta;

  if (!VRSTE.includes(vrsta)) {
    return res.status(400).json({ message: "Neispravna vrsta računa." });
  }
  if (!vrstaDozvoljena(req.user, vrsta)) {
    return res.status(403).json({
      message: `Vaša firma nema uključenu ${vrsta === "VP" ? "veleprodaju" : "maloprodaju"}.`,
    });
  }

  const podaci = {
    vrsta,
    magacin_id: id(b.magacinId),
    partner_id: b.partnerId ? id(b.partnerId) : null,
    datum_racuna: datum(b.datumRacuna),
    datum_valute: b.datumValute ? datum(b.datumValute) : null,
    nacin_placanja: b.nacinPlacanja,
    napomena: tekst(b.napomena, 500),
    stavke: [],
  };
  const stavke = Array.isArray(b.stavke) ? b.stavke : [];

  let greska =
    (!podaci.magacin_id && "Izaberite magacin.") ||
    (b.partnerId && !podaci.partner_id && "Neispravan kupac.") ||
    (vrsta === "VP" && !podaci.partner_id && "Na veleprodajnom računu kupac je obavezan.") ||
    (!NACINI_PLACANJA.includes(podaci.nacin_placanja) && "Izaberite način plaćanja.") ||
    (vrsta === "VP" &&
      !NACINI_PLACANJA_VP.includes(podaci.nacin_placanja) &&
      "VP račun se plaća virmanom, karticom ili čekom.") ||
    (podaci.nacin_placanja === "virman" && !podaci.partner_id && "Plaćanje virmanom zahtijeva kupca.") ||
    (!podaci.datum_racuna && "Unesite datum računa.") ||
    (b.datumValute && !podaci.datum_valute && "Neispravan datum valute.") ||
    (podaci.datum_valute &&
      podaci.datum_valute < podaci.datum_racuna &&
      "Datum valute ne može biti prije datuma računa.") ||
    (stavke.length === 0 && "Račun nema stavki.") ||
    (stavke.length > MAX_STAVKI && `Račun može imati najviše ${MAX_STAVKI} stavki.`);

  if (!greska) {
    const artikli = new Set();
    for (const [i, s] of stavke.entries()) {
      const [g, st] = provjeriStavku(s, i + 1, vrsta);
      if (g) {
        greska = g;
        break;
      }
      if (artikli.has(st.artikal_id)) {
        greska = `Stavka ${i + 1}: artikal je već na računu.`;
        break;
      }
      artikli.add(st.artikal_id);
      podaci.stavke.push(st);
    }
  }

  if (greska) return res.status(400).json({ message: greska });

  try {
    const novi = await RacuniService.racuniUnos(req.user, podaci, req.ip);
    res.status(201).json({ success: true, racun: novi });
  } catch (err) {
    posaljiGresku(res, err, "racuni_unos");
  }
};

export const storno = async (req, res) => {
  const racunId = id(req.params.id);
  if (!racunId) return res.status(400).json({ message: "Neispravan račun." });
  try {
    const s = await RacuniService.racuniStorno(req.user, racunId, req.ip);
    res.json({ success: true, storno: s });
  } catch (err) {
    posaljiGresku(res, err, "racuni_storno");
  }
};

// Tijelo zahtjeva za ESIR (browser ga šalje uređaju na lokalnoj mreži)
export const esirZahtjev = async (req, res) => {
  const racunId = id(req.params.id);
  if (!racunId) return res.status(400).json({ message: "Neispravan račun." });
  try {
    res.json(await RacuniService.esirZahtjev(req.user, racunId));
  } catch (err) {
    posaljiGresku(res, err, "racuni esir zahtjev");
  }
};

// Rezultat fiskalizacije: { uspjesno: true, odgovor: {...ESIR invoiceResponse} }
// ili { uspjesno: false, greska: "poruka" }
export const fiskalizacija = async (req, res) => {
  const racunId = id(req.params.id);
  if (!racunId) return res.status(400).json({ message: "Neispravan račun." });
  const b = req.body ?? {};
  const uspjesno = b.uspjesno === true;
  const odgovor = b.odgovor && typeof b.odgovor === "object" ? b.odgovor : null;

  if (uspjesno && !tekst(odgovor?.invoiceNumber, 60)) {
    return res.status(400).json({ message: "Nedostaje fiskalni broj." });
  }
  if (!uspjesno && !tekst(b.greska, 500)) {
    return res.status(400).json({ message: "Nedostaje opis greške." });
  }

  try {
    const r = await RacuniService.racuniFiskalizacijaUpis(
      req.user,
      racunId,
      { uspjesno, odgovor, greska: tekst(b.greska, 500) },
      req.ip,
    );
    res.json({ success: true, racun: r });
  } catch (err) {
    posaljiGresku(res, err, "racuni_fiskalizacija_upis");
  }
};
