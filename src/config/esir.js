// ESIR (fiskalni uređaji) – podešavanja po klijentu iz fajla .env_esir.
//
// Fajl se čita pri svakom zahtjevu ako je izmijenjen (prati se vrijeme
// izmjene), pa promjena IP adrese ili ključa ne traži restart servera.
// Nazivi ključeva (K0001 = baza okvir_k0001, uređaj VP ili MP):
//   ESIR_INVOICE_TYPE              Training | Normal (za sve klijente)
//   ESIR_K0001_INVOICE_TYPE        (opciono) samo za tog klijenta
//   ESIR_K0001_VP_URL              npr. http://192.168.0.250:3566
//   ESIR_K0001_VP_API_KEY
//   ESIR_K0001_VP_PIN              (opciono) za automatski unos PIN-a
//   ESIR_K0001_VP_STAMPA           1 = uređaj sam štampa isječak
//   ESIR_K0001_VP_SIRINA           58 ili 80 (mm) – širina isječka
//   ESIR_SAMO_JSON                 1 = test: ništa se ne šalje na ESIR,
//                                  program samo prikaže JSON zahtjeva
//   ESIR_K0001_SAMO_JSON           (opciono) 1/0 samo za tog klijenta
// Vidi .env_esir.example.
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

const PUTANJA = path.resolve(process.cwd(), ".env_esir");
const INVOICE_TYPES = ["Normal", "Training", "Proforma", "Copy", "Advance"];

let kes = { mtime: -1, vrijednosti: {} };

const procitaj = () => {
  try {
    const { mtimeMs } = fs.statSync(PUTANJA);
    if (mtimeMs !== kes.mtime) {
      kes = { mtime: mtimeMs, vrijednosti: dotenv.parse(fs.readFileSync(PUTANJA)) };
    }
  } catch {
    kes = { mtime: -1, vrijednosti: {} };
  }
  return kes.vrijednosti;
};

/** "okvir_k0001" -> "K0001" (null ako baza nije ispravna) */
const oznakaKlijenta = (bazaKlijenta) => {
  const m = /^okvir_(k\d{4})$/.exec(bazaKlijenta || "");
  return m ? m[1].toUpperCase() : null;
};

const ispravanUrl = (v) => /^https?:\/\/[^\s/]+(:\d+)?\/?$/i.test(v || "");

/**
 * Podešavanja jednog uređaja (VP ili MP) za klijenta; null = nije podešen.
 * @returns {null | {url: string, apiKey: string, pin: string, stampa: boolean, sirina: 58|80}}
 */
export const esirUredjaj = (bazaKlijenta, uredjaj) => {
  const k = oznakaKlijenta(bazaKlijenta);
  if (!k || !["VP", "MP"].includes(uredjaj)) return null;
  const v = procitaj();
  const p = `ESIR_${k}_${uredjaj}_`;
  const url = (v[`${p}URL`] || "").trim();
  if (!ispravanUrl(url)) return null;
  return {
    url: url.replace(/\/$/, ""),
    apiKey: (v[`${p}API_KEY`] || "").trim(),
    pin: (v[`${p}PIN`] || "").trim(),
    stampa: v[`${p}STAMPA`] === "1",
    sirina: v[`${p}SIRINA`] === "80" ? 80 : 58,
  };
};

/** Test režim: zahtjev se ne šalje na ESIR, samo se prikaže JSON */
export const esirSamoJson = (bazaKlijenta) => {
  const k = oznakaKlijenta(bazaKlijenta);
  const v = procitaj();
  const vrijednost = (k && v[`ESIR_${k}_SAMO_JSON`]) || v.ESIR_SAMO_JSON || "0";
  return vrijednost.trim() === "1";
};

/** Vrsta računa za ESIR (Training dok se ne pređe na Normal) */
export const esirInvoiceType = (bazaKlijenta) => {
  const k = oznakaKlijenta(bazaKlijenta);
  const v = procitaj();
  const t = (k && v[`ESIR_${k}_INVOICE_TYPE`]) || v.ESIR_INVOICE_TYPE || "Training";
  return INVOICE_TYPES.includes(t) ? t : "Training";
};
