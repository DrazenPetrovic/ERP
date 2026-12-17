import { withKlijent, withMaster, callProcedure, callProcedureSkupovi } from "./db.service.js";
import { esirInvoiceType, esirSamoJson, esirUredjaj } from "../config/esir.js";

// Artikli sa zalihom u izabranom magacinu (izbor artikla na računu)
export const racuniArtikli = (bazaKlijenta, magacinId, pretraga, limit) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "racuni_artikli", [magacinId, pretraga, limit]),
  );

/**
 * @param {string} bazaKlijenta
 * @param {{vrsta: string|null, datumOd: string|null, datumDo: string|null, pretraga: string|null, fiskalni: string|null, status: string|null, limit: number}} f
 */
export const racuniPregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "racuni_pregled", [
      f.vrsta,
      f.datumOd,
      f.datumDo,
      f.pretraga,
      f.fiskalni,
      f.status,
      f.limit,
    ]),
  );

const detaljiNaVezi = async (conn, id) => {
  const [zaglavlje = [], stavke = []] = await callProcedureSkupovi(conn, "racuni_detalji", [id]);
  if (!zaglavlje[0]) return null;
  const { fiskalni_odgovor, ...racun } = zaglavlje[0];
  return { racun, stavke };
};

// Zaglavlje i stavke jednog računa (null ako ne postoji)
export const racuniDetalji = (bazaKlijenta, id) =>
  withKlijent(bazaKlijenta, (conn) => detaljiNaVezi(conn, id));

/**
 * Podaci za štampu: račun i stavke iz baze klijenta, firma (zaglavlje
 * računa) i ime operatera koji je račun izdao iz okvir_master. Firma i
 * operater se traže samo za klijenta prijavljenog korisnika.
 */
export const racuniStampa = async (user, id) => {
  const d = await racuniDetalji(user.bazaKlijenta, id);
  if (!d) return null;
  const { firma, fakturisao } = await withMaster(async (conn) => {
    const [f] = await conn.execute(
      `SELECT naziv, jib, pdv_broj, adresa, grad, telefon, email
         FROM klijenti WHERE id = ?`,
      [user.klijentId ?? 0],
    );
    const [k] = await conn.execute(
      `SELECT ime_prezime FROM korisnici WHERE id = ? AND klijent_id = ?`,
      [d.racun.created_by ?? 0, user.klijentId ?? 0],
    );
    return { firma: f[0] ?? null, fakturisao: k[0]?.ime_prezime ?? null };
  });
  return { ...d, firma, fakturisao };
};

const ip45 = (ip) => ip?.slice(0, 45) ?? null;

/** @returns {Promise<{id: number, vrsta_racuna: string, broj: number, godina: number, za_placanje: string}>} */
export const racuniUnos = (user, podaci, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "racuni_unos", [
      JSON.stringify(podaci),
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });

export const racuniStorno = (user, id, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "racuni_storno", [
      id,
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });

// sdcDateTime (ISO sa zonom) -> "yyyy-mm-dd hh:mm:ss" u UTC (pravilo 6)
const uUtc = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19).replace("T", " ");
};

/**
 * Upis rezultata fiskalizacije.
 * @param {{uspjesno: boolean, odgovor?: object, greska?: string}} r
 */
export const racuniFiskalizacijaUpis = (user, id, r, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const o = r.odgovor ?? {};
    // Čuva se samo ono što treba za refundaciju i provjeru (bez slika i journala)
    const sazetak = r.uspjesno
      ? {
          invoiceNumber: o.invoiceNumber,
          invoiceCounter: o.invoiceCounter,
          sdcDateTime: o.sdcDateTime,
          totalAmount: o.totalAmount,
          requestedBy: o.requestedBy,
          signedBy: o.signedBy,
          verificationUrl: o.verificationUrl,
          businessName: o.businessName,
          locationName: o.locationName,
        }
      : null;
    const rows = await callProcedure(conn, "racuni_fiskalizacija_upis", [
      id,
      r.uspjesno ? 1 : 0,
      r.uspjesno ? String(o.invoiceNumber ?? "").slice(0, 60) : null,
      r.uspjesno ? String(o.invoiceCounter ?? "").slice(0, 60) || null : null,
      r.uspjesno ? uUtc(o.sdcDateTime) : null,
      r.uspjesno ? String(o.verificationUrl ?? "").slice(0, 500) || null : null,
      sazetak ? JSON.stringify(sazetak) : null,
      r.uspjesno ? null : String(r.greska ?? "").slice(0, 500),
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });

// ── ESIR zahtjev ──────────────────────────────────────────────────────
// Zahtjev za POST /api/invoices se sastavlja ovdje, iz podataka u bazi,
// da fiskalni račun bude tačno ono što je sačuvano. Šalje ga browser
// (ESIR je na lokalnoj mreži klijenta, server ga ne vidi).

// Poreske oznake su na ESIR-u ćirilična slova; u bazi su latinicom.
// (Е = U+0415, К = U+041A, А = U+0410 – izgledaju isto kao latinična.)
const CIRILICA = {
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х",
};
const esirOznaka = (o) => CIRILICA[String(o ?? "").toUpperCase()] ?? String(o ?? "");

const NACIN_U_ESIR = {
  gotovina: "Cash",
  kartica: "Card",
  cek: "Check",
  virman: "WireTransfer",
  vaucer: "Voucher",
  ostalo: "Other",
};

// Isječak: preporučene vrijednosti iz ESIR dokumentacije
const SLIP = {
  58: { receiptSlipWidth: 386, receiptSlipFontSizeNormal: 23, receiptSlipFontSizeLarge: 27 },
  80: { receiptSlipWidth: 576, receiptSlipFontSizeNormal: 25, receiptSlipFontSizeLarge: 30 },
};

// GTIN je obavezan (8–14 znakova): barkod, a bez njega šifra artikla na 13 cifara
const gtin = (s) => {
  const barkod = String(s.artikal_barkod ?? "").trim();
  if (/^\d{8,14}$/.test(barkod)) return barkod;
  return String(s.artikal_sifra ?? "").replace(/\D/g, "").padStart(13, "0").slice(-13);
};

const iznos2 = (v) => Math.round(Math.abs(Number(v)) * 100) / 100;

export const esirRequestId = (racunId) => `OKVIR-R${racunId}`;

/**
 * Sastavlja tijelo zahtjeva za ESIR za račun (prodaja) ili storno (refundacija).
 * Baca grešku sa status 400 ako račun ne čeka fiskalizaciju.
 * Uređaj ne mora biti podešen – tada (i u test režimu ESIR_SAMO_JSON)
 * browser samo prikaže JSON zahtjeva, bez slanja.
 * @returns {Promise<{uredjaj: "VP"|"MP", requestId: string, body: object,
 *   podesen: boolean, samoJson: boolean}>}
 */
export const esirZahtjev = (user, id) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const d = await detaljiNaVezi(conn, id);
    const greska = (poruka, status = 400) => Object.assign(new Error(poruka), { status });
    if (!d) throw greska("Račun ne postoji.", 404);

    const r = d.racun;
    if (!["ceka", "greska"].includes(r.fiskalni_status)) {
      throw greska(
        r.fiskalni_status === "fiskalizovan"
          ? "Račun je već fiskalizovan."
          : "Ovaj račun se ne fiskalizuje.",
      );
    }
    const jeStorno = r.storno_za_id !== null;
    if (!jeStorno && r.status === "storniran") throw greska("Račun je storniran.");
    if (jeStorno && (r.original_fiskalni_status !== "fiskalizovan" || !r.original_fiskalni_broj)) {
      throw greska("Original nije fiskalizovan – storno se ne šalje na ESIR.");
    }

    const uredjaj = r.vrsta_racuna;
    // Nepodešen uređaj: zahtjev se ipak sastavlja (prikaz JSON-a), isječak 80 mm
    const podesavanje = esirUredjaj(user.bazaKlijenta, uredjaj) ?? { stampa: false, sirina: 80 };

    const jib = String(r.kupac_jib ?? "").trim();
    const invoiceRequest = {
      invoiceType: esirInvoiceType(user.bazaKlijenta),
      transactionType: jeStorno ? "Refund" : "Sale",
      referentDocumentNumber: jeStorno ? r.original_fiskalni_broj : null,
      referentDocumentDT: jeStorno ? r.original_sdc_vrijeme : null,
      ...(jib ? { buyerId: jib, buyerCostCenterId: String(r.kupac ?? "").slice(0, 50) } : {}),
      payment: [
        { amount: iznos2(r.za_placanje), paymentType: NACIN_U_ESIR[r.nacin_placanja] ?? "Other" },
      ],
      // Refundacija ima isti sadržaj kao original – pozitivne količine i iznosi
      items: d.stavke.map((s) => ({
        name: String(s.artikal).slice(0, 2048),
        gtin: gtin(s),
        labels: [esirOznaka(s.fiskalna_oznaka)],
        unitPrice: iznos2(s.cijena_sa_pdv),
        quantity: Math.abs(Number(s.kolicina)),
        totalAmount: iznos2(s.iznos),
        discount: 0,
        discountAmount: 0,
      })),
      cashier: String(user.username ?? "").toUpperCase(),
    };

    return {
      uredjaj,
      requestId: esirRequestId(r.id),
      podesen: esirUredjaj(user.bazaKlijenta, uredjaj) !== null,
      samoJson: esirSamoJson(user.bazaKlijenta),
      body: {
        print: podesavanje.stampa,
        renderReceiptImage: true,
        receiptLayout: "Slip",
        receiptImageFormat: "Png",
        ...SLIP[podesavanje.sirina],
        invoiceRequest,
      },
    };
  });
