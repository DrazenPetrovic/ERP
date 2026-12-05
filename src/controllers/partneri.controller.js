import * as PartneriService from "../services/partneri.service.js";
import {
  tekst,
  broj,
  IZNOS_REGEX,
  PROCENAT_REGEX,
  PREGLED_LIMIT,
  posaljiGresku,
} from "../utils/validacija.js";

const TIPOVI = ["kupac", "dobavljac", "kupac_dobavljac"];
const VRSTE_LICA = ["pravno", "fizicko"];
const ENTITETI = ["RS", "FBIH", "BD"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const pregled = async (req, res) => {
  const q = req.query;
  const filteri = {
    pretraga: tekst(q.pretraga, 100),
    // U pregledu se filtrira samo kupac/dobavljac; procedura uključuje i "oba"
    tip: ["kupac", "dobavljac"].includes(q.tip) ? q.tip : null,
    samoAktivni: q.aktivni !== "0",
    limit: PREGLED_LIMIT + 1,
  };

  try {
    const rows = await PartneriService.partneriPregled(req.user.bazaKlijenta, filteri);
    res.json({
      partneri: rows.slice(0, PREGLED_LIMIT),
      imaJos: rows.length > PREGLED_LIMIT,
    });
  } catch (err) {
    posaljiGresku(res, err, "partneri_pregled");
  }
};

export const unos = async (req, res) => {
  const b = req.body ?? {};

  // Šifra se dodjeljuje automatski
  const rok = broj(b.rokPlacanjaDana) || "0";
  const rabat = broj(b.rabatProcenat) || "0";
  const limit = broj(b.kreditniLimit) || null;

  const partner = {
    naziv: tekst(b.naziv, 200),
    puniNaziv: tekst(b.puniNaziv, 300),
    tip: b.tip,
    vrstaLica: b.vrstaLica,
    jib: tekst(b.jib, 13),
    pdvBroj: tekst(b.pdvBroj, 12),
    pdvObveznik: b.pdvObveznik ? 1 : 0,
    adresa: tekst(b.adresa, 200),
    postanskiBroj: tekst(b.postanskiBroj, 10),
    mjesto: tekst(b.mjesto, 100),
    entitet: b.entitet ? b.entitet : null,
    drzava: (tekst(b.drzava, 2) || "BA").toUpperCase(),
    telefon: tekst(b.telefon, 50),
    email: tekst(b.email, 150),
    kontaktOsoba: tekst(b.kontaktOsoba, 150),
    ziroRacun: tekst(b.ziroRacun, 30),
    banka: tekst(b.banka, 100),
    rokPlacanjaDana: Number(rok),
    rabatProcenat: rabat,
    kreditniLimit: limit,
    napomena: tekst(b.napomena, 2000),
  };

  const greska =
    (!partner.naziv && "Naziv partnera je obavezan.") ||
    (!TIPOVI.includes(partner.tip) && "Neispravan tip partnera.") ||
    (!VRSTE_LICA.includes(partner.vrstaLica) && "Neispravna vrsta lica.") ||
    (partner.entitet && !ENTITETI.includes(partner.entitet) && "Neispravan entitet.") ||
    (!/^[A-Z]{2}$/.test(partner.drzava) && "Država mora biti oznaka od 2 slova (npr. BA).") ||
    (partner.jib && !/^\d{13}$/.test(partner.jib) && "JIB mora imati tačno 13 cifara.") ||
    (partner.pdvBroj && !/^\d{12}$/.test(partner.pdvBroj) &&
      "PDV broj mora imati tačno 12 cifara.") ||
    (partner.email && !EMAIL_REGEX.test(partner.email) && "Neispravna email adresa.") ||
    ((!/^\d{1,4}$/.test(rok) || partner.rokPlacanjaDana > 365) &&
      "Rok plaćanja mora biti broj dana (0–365).") ||
    ((!PROCENAT_REGEX.test(rabat) || Number(rabat) > 100) &&
      "Rabat mora biti procenat između 0 i 100.") ||
    (limit && !IZNOS_REGEX.test(limit) && "Kreditni limit mora biti pozitivan iznos.");

  if (greska) return res.status(400).json({ message: greska });

  try {
    const novi = await PartneriService.partneriUnos(req.user, partner, req.ip);
    res.status(201).json({ success: true, partner: novi });
  } catch (err) {
    posaljiGresku(res, err, "partneri_unos");
  }
};
