import * as KalkulacijeService from "../services/kalkulacije.service.js";
import {
  tekst,
  id,
  broj,
  KOLICINA_REGEX,
  IZNOS_REGEX,
  PROCENAT_REGEX,
  CIJENA_REGEX,
  DATUM_REGEX,
  PREGLED_LIMIT,
  posaljiGresku,
} from "../utils/validacija.js";

const VRSTE = ["VP", "MP"];
const OBRACUNI_PDV = ["bez", "domaci", "ino"];
const MAX_STAVKI = 500;
const MAX_TROSKOVA = 50;

// Klijent bez veleprodaje ne smije unositi VP kalkulacije (i obrnuto).
// Stari tokeni nemaju ove podatke – tada je dozvoljeno.
const vrstaDozvoljena = (user, vrsta) =>
  vrsta === "VP" ? user.imaVeleprodaju !== false : user.imaMaloprodaju !== false;

const datum = (v) => {
  const s = String(v ?? "").trim();
  return DATUM_REGEX.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

// Broj kao string (bez gubitka preciznosti); prazno = "0"
const decimalni = (v) => broj(v) || "0";

export const sifarnici = async (req, res) => {
  try {
    res.json(await KalkulacijeService.sifarnici(req.user.bazaKlijenta));
  } catch (err) {
    posaljiGresku(res, err, "kalkulacije sifarnici");
  }
};

export const pregled = async (req, res) => {
  const q = req.query;
  const filteri = {
    vrsta: VRSTE.includes(q.vrsta) ? q.vrsta : null,
    datumOd: q.datumOd ? datum(q.datumOd) : null,
    datumDo: q.datumDo ? datum(q.datumDo) : null,
    pretraga: tekst(q.pretraga, 100),
    limit: PREGLED_LIMIT + 1,
  };
  if ((q.datumOd && !filteri.datumOd) || (q.datumDo && !filteri.datumDo)) {
    return res.status(400).json({ message: "Neispravan datum u filteru." });
  }

  try {
    const rows = await KalkulacijeService.kalkulacijePregled(req.user.bazaKlijenta, filteri);
    res.json({
      kalkulacije: rows.slice(0, PREGLED_LIMIT),
      imaJos: rows.length > PREGLED_LIMIT,
    });
  } catch (err) {
    posaljiGresku(res, err, "kalkulacije_pregled");
  }
};

export const detalji = async (req, res) => {
  const kalkulacijaId = id(req.params.id);
  if (!kalkulacijaId) return res.status(400).json({ message: "Neispravna kalkulacija." });

  try {
    const d = await KalkulacijeService.kalkulacijeDetalji(req.user.bazaKlijenta, kalkulacijaId);
    if (!d) return res.status(404).json({ message: "Kalkulacija ne postoji." });
    res.json(d);
  } catch (err) {
    posaljiGresku(res, err, "kalkulacije_detalji");
  }
};

// Provjera jedne stavke robe; vraća [greška, stavka]
const provjeriStavku = (s, rb, vrsta) => {
  const st = {
    artikal_id: id(s?.artikalId),
    kolicina: decimalni(s?.kolicina),
    cijena: decimalni(s?.cijena),
    rabat: decimalni(s?.rabat),
    akcijski_rabat: decimalni(s?.akcijskiRabat),
    vpc: vrsta === "VP" ? decimalni(s?.vpc) : "0",
    mpc: vrsta === "MP" ? decimalni(s?.mpc) : "0",
  };
  const p = `Stavka ${rb}: `;
  const greska =
    (!st.artikal_id && `${p}izaberite artikal.`) ||
    ((!KOLICINA_REGEX.test(st.kolicina) || Number(st.kolicina) <= 0) &&
      `${p}količina mora biti veća od 0 (najviše 3 decimale).`) ||
    (!CIJENA_REGEX.test(st.cijena) && `${p}neispravna fakturna cijena (najviše 4 decimale).`) ||
    ((!PROCENAT_REGEX.test(st.rabat) || Number(st.rabat) > 100) &&
      `${p}rabat mora biti između 0 i 100 (najviše 2 decimale), poslato: "${st.rabat}".`) ||
    ((!PROCENAT_REGEX.test(st.akcijski_rabat) || Number(st.akcijski_rabat) > 100) &&
      `${p}akcijski rabat mora biti između 0 i 100 (najviše 2 decimale), poslato: "${st.akcijski_rabat}".`) ||
    (vrsta === "VP" &&
      (!CIJENA_REGEX.test(st.vpc) || Number(st.vpc) <= 0) &&
      `${p}unesite VPC (najviše 4 decimale).`) ||
    (vrsta === "MP" &&
      (!CIJENA_REGEX.test(st.mpc) || Number(st.mpc) <= 0) &&
      `${p}unesite MPC (najviše 4 decimale).`);
  return [greska || null, st];
};

// Provjera jednog računa zavisnog troška; vraća [greška, račun]
const provjeriTrosak = (t, rb) => {
  const p = `Trošak ${rb}: `;
  const racun = {
    partner_id: id(t?.partnerId),
    broj_racuna: tekst(t?.brojRacuna, 50),
    datum_racuna: datum(t?.datumRacuna),
    tip_dokumenta_kuf: /^\d{2}$/.test(String(t?.tipDokumentaKuf ?? "")) ? t.tipDokumentaKuf : "01",
    stavke: [],
  };
  const stavke = Array.isArray(t?.stavke) ? t.stavke : [];
  let greska =
    (!racun.partner_id && `${p}izaberite partnera.`) ||
    (!racun.broj_racuna && `${p}unesite broj računa.`) ||
    (!racun.datum_racuna && `${p}unesite datum računa.`) ||
    (stavke.length === 0 && `${p}račun nema stavki.`);
  if (greska) return [greska, racun];

  for (const [i, s] of stavke.entries()) {
    const sp = `${p}stavka ${i + 1}: `;
    const st = {
      vrsta_troska_id: id(s?.vrstaTroskaId),
      artikal_id: s?.artikalId ? id(s.artikalId) : null,
      napomena: tekst(s?.napomena, 255),
      obracun_pdv: s?.obracunPdv,
      samo_pdv: s?.samoPdv ? 1 : 0,
      iznos: decimalni(s?.iznos),
      iznos_pdv: decimalni(s?.iznosPdv),
    };
    greska =
      (!st.vrsta_troska_id && `${sp}izaberite vrstu troška.`) ||
      (s?.artikalId && !st.artikal_id && `${sp}neispravan artikal.`) ||
      (!OBRACUNI_PDV.includes(st.obracun_pdv) && `${sp}neispravan obračun PDV-a.`) ||
      (!IZNOS_REGEX.test(st.iznos) && `${sp}neispravan iznos (najviše 2 decimale).`) ||
      (!IZNOS_REGEX.test(st.iznos_pdv) && `${sp}neispravan PDV (najviše 2 decimale).`);
    if (greska) return [greska, racun];
    racun.stavke.push(st);
  }
  return [null, racun];
};

export const unos = async (req, res) => {
  const b = req.body ?? {};
  const vrsta = b.vrsta;

  if (!VRSTE.includes(vrsta)) {
    return res.status(400).json({ message: "Neispravna vrsta kalkulacije." });
  }
  if (!vrstaDozvoljena(req.user, vrsta)) {
    return res.status(403).json({
      message: `Vaša firma nema uključenu ${vrsta === "VP" ? "veleprodaju" : "maloprodaju"}.`,
    });
  }

  const podaci = {
    vrsta,
    magacin_id: id(b.magacinId),
    dobavljac_id: id(b.dobavljacId),
    broj_fakture: tekst(b.brojFakture, 50),
    datum_fakture: datum(b.datumFakture),
    datum_kalkulacije: datum(b.datumKalkulacije),
    datum_valute: datum(b.datumValute),
    // ino_dobavljac i u_sistemu_pdv procedura uzima iz partnera
    napomena: tekst(b.napomena, 500),
    stavke: [],
    troskovi: [],
  };

  const stavke = Array.isArray(b.stavke) ? b.stavke : [];
  const troskovi = Array.isArray(b.troskovi) ? b.troskovi : [];

  let greska =
    (!podaci.magacin_id && "Izaberite magacin.") ||
    (!podaci.dobavljac_id && "Izaberite dobavljača.") ||
    (!podaci.broj_fakture && "Unesite broj fakture dobavljača.") ||
    (!podaci.datum_fakture && "Unesite datum fakture.") ||
    (!podaci.datum_kalkulacije && "Unesite datum kalkulacije.") ||
    (!podaci.datum_valute && "Unesite datum valute.") ||
    (podaci.datum_valute < podaci.datum_fakture &&
      "Datum valute ne može biti prije datuma fakture.") ||
    (stavke.length === 0 && "Kalkulacija nema stavki.") ||
    (stavke.length > MAX_STAVKI && `Kalkulacija može imati najviše ${MAX_STAVKI} stavki.`) ||
    (troskovi.length > MAX_TROSKOVA && `Najviše ${MAX_TROSKOVA} računa troškova.`);

  if (!greska) {
    const artikli = new Set();
    for (const [i, s] of stavke.entries()) {
      const [g, st] = provjeriStavku(s, i + 1, vrsta);
      if (g) {
        greska = g;
        break;
      }
      if (artikli.has(st.artikal_id)) {
        greska = `Stavka ${i + 1}: artikal je već na kalkulaciji.`;
        break;
      }
      artikli.add(st.artikal_id);
      podaci.stavke.push(st);
    }
  }

  if (!greska) {
    for (const [i, t] of troskovi.entries()) {
      const [g, racun] = provjeriTrosak(t, i + 1);
      if (g) {
        greska = g;
        break;
      }
      podaci.troskovi.push(racun);
    }
  }

  if (greska) return res.status(400).json({ message: greska });

  try {
    const nova = await KalkulacijeService.kalkulacijeUnos(req.user, podaci, req.ip);
    res.status(201).json({ success: true, kalkulacija: nova });
  } catch (err) {
    posaljiGresku(res, err, "kalkulacije_unos");
  }
};

export const storno = async (req, res) => {
  const kalkulacijaId = id(req.params.id);
  if (!kalkulacijaId) return res.status(400).json({ message: "Neispravna kalkulacija." });

  try {
    const s = await KalkulacijeService.kalkulacijeStorno(req.user, kalkulacijaId, req.ip);
    res.json({ success: true, storno: s });
  } catch (err) {
    posaljiGresku(res, err, "kalkulacije_storno");
  }
};
