import * as PartneriService from "../services/partneri.service.js";
import {
  tekst,
  id,
  broj,
  IZNOS_REGEX,
  PROCENAT_REGEX,
  limitPregleda,
  posaljiGresku,
} from "../utils/validacija.js";

const TIPOVI = ["kupac", "dobavljac", "kupac_dobavljac"];
const VRSTE_LICA = ["pravno", "fizicko"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const pregled = async (req, res) => {
  const q = req.query;
  const limit = limitPregleda(q);
  const filteri = {
    pretraga: tekst(q.pretraga, 100),
    // U pregledu se filtrira samo kupac/dobavljac; procedura uključuje i "oba"
    tip: ["kupac", "dobavljac"].includes(q.tip) ? q.tip : null,
    samoAktivni: q.aktivni !== "0",
    limit: limit + 1,
  };

  try {
    const rows = await PartneriService.partneriPregled(req.user.bazaKlijenta, filteri);
    res.json({
      partneri: rows.slice(0, limit),
      imaJos: rows.length > limit,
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
    // PIB (PDV broj, 12 cifara) je osnova ulaska u sistem PDV-a
    pdvObveznik: /^\d{12}$/.test(String(b.pdvBroj ?? "").trim()) ? 1 : 0,
    adresa: tekst(b.adresa, 200),
    // Mjesto iz šifarnika – poštanski broj, entitet i državu procedura uzima iz njega
    mjestoId: id(b.mjestoId),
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
    (!partner.mjestoId && "Izaberite mjesto partnera.") ||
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
