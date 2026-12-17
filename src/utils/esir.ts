// Klijent za ESIR (napredni ESIR sertifikovan od PURS-a) – HTTP REST JSON API.
// Rađeno po uzoru na KANCELARIJA_WEB (fiskalniRacuni.ts).
//
// ESIR je na lokalnoj mreži klijenta, pa ga zove browser direktno, a ne
// server. Adrese i ključevi dolaze sa servera (/api/esir/konfiguracija),
// iz fajla .env_esir – svaka firma dobija samo svoje uređaje.
// Tijelo zahtjeva za račun sastavlja server iz baze
// (/api/racuni/:id/esir-zahtjev), da fiskalni račun bude isto što je sačuvano.
import { apiGet, apiPost } from "./api";

export type EsirUredjaj = "VP" | "MP";

export interface EsirPodesavanje {
  url: string;
  apiKey: string;
  imaPin: boolean;
  stampa: boolean;
  sirina: 58 | 80;
}

interface EsirKonfiguracija {
  invoiceType: string;
  /** Test režim (ESIR_SAMO_JSON=1): ništa se ne šalje, samo se prikaže JSON */
  samoJson: boolean;
  uredjaji: Record<EsirUredjaj, EsirPodesavanje | null>;
}

let konfiguracija: Promise<EsirKonfiguracija> | null = null;

/** Podešavanja sa servera (keširana; osvjezi = ponovo učitati) */
export const ucitajKonfiguraciju = (osvjezi = false) => {
  if (!konfiguracija || osvjezi) {
    konfiguracija = apiGet<EsirKonfiguracija>("/api/esir/konfiguracija").catch(
      (e) => {
        konfiguracija = null;
        throw e;
      },
    );
  }
  return konfiguracija;
};

export const podesavanjeUredjaja = async (u: EsirUredjaj) =>
  (await ucitajKonfiguraciju()).uredjaji[u];

export const jeSamoJson = async () => (await ucitajKonfiguraciju()).samoJson;

const esirFetch = async (
  u: EsirUredjaj,
  putanja: string,
  init: RequestInit = {},
  timeoutMs = 15000,
): Promise<Response> => {
  const p = await podesavanjeUredjaja(u);
  if (!p) throw new Error(`ESIR za ${u} račune nije podešen (.env_esir).`);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${p.apiKey}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json; charset=UTF-8");
  }
  return fetch(`${p.url}${putanja}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
};

// ── Dostupnost i status ────────────────────────────────────────────────

/** GET /api/attention – ESIR radi i API ključ je ispravan */
export const proveriDostupnost = async (u: EsirUredjaj): Promise<boolean> => {
  try {
    return (await esirFetch(u, "/api/attention", { method: "GET" }, 5000)).ok;
  } catch {
    return false;
  }
};

export interface EsirStatus {
  sdcDateTime: string;
  gsc?: string[];
  deviceSerialNumber: string;
  lastInvoiceNumber?: string;
}

export const preuzmiStatus = async (u: EsirUredjaj): Promise<EsirStatus> => {
  const res = await esirFetch(u, "/api/status", { method: "GET" }, 8000);
  if (!res.ok)
    throw new Error(`Greška pri čitanju statusa ESIR-a (${res.status}).`);
  return res.json();
};

// Kod "1500" u gsc = bezbjednosni element čeka PIN (dokumentovan način)
export const jePotrebanPin = (s: EsirStatus) =>
  s.gsc?.includes("1500") ?? false;

// ── PIN ───────────────────────────────────────────────────────────────

const PIN_PORUKE: Record<string, string> = {
  "0100": "PIN je ispravno unesen",
  "1300": "Bezbjednosni element nije prisutan",
  "2400": "LPFR nije spreman",
  "2800": "Pogrešan format PIN-a",
  "2806": "Pogrešan format PIN-a",
};

// Bezbjednosni element se trajno zaključava (PUK) poslije nekoliko
// pogrešnih PIN-ova – poslije 3 neuspjeha program više ne šalje PIN
// sam, nego samo ručno ukucan.
const MAX_POKUSAJA_PINA = 3;
const neuspjesniPin: Record<EsirUredjaj, number> = { VP: 0, MP: 0 };

export const jeZakljucanZbogPina = (u: EsirUredjaj) =>
  neuspjesniPin[u] >= MAX_POKUSAJA_PINA;

export interface PinRezultat {
  uspjesno: boolean;
  kod: string;
  poruka: string;
}

export const unesiPin = async (
  u: EsirUredjaj,
  pin: string,
  opcije: { rucniUnos?: boolean } = {},
): Promise<PinRezultat> => {
  if (jeZakljucanZbogPina(u) && !opcije.rucniUnos) {
    return {
      uspjesno: false,
      kod: "LOCKED",
      poruka: `Zaustavljeno poslije ${MAX_POKUSAJA_PINA} neuspješna pokušaja – unesite PIN ručno.`,
    };
  }
  // Dokumentacija kaže text/plain, ali primjer šalje sirov tekst uz application/json
  const res = await esirFetch(u, "/api/pin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: pin,
  });
  let kod: string;
  try {
    kod = String(await res.json());
  } catch {
    kod = String(res.status);
  }
  const uspjesno = kod === "0100";
  neuspjesniPin[u] = uspjesno ? 0 : neuspjesniPin[u] + 1;
  return {
    uspjesno,
    kod,
    poruka: PIN_PORUKE[kod] ?? `Nepoznat status (${kod})`,
  };
};

/** PIN iz .env_esir (server ga daje tek na izričit zahtjev) */
export const preuzmiPinIzKonfiguracije = (u: EsirUredjaj) =>
  apiPost<{ pin: string }>("/api/esir/pin", { uredjaj: u }).then((r) => r.pin);

// ── Fiskalizacija ─────────────────────────────────────────────────────

export interface EsirInvoiceResponse {
  invoiceNumber: string;
  invoiceCounter: string;
  sdcDateTime: string;
  totalAmount: number;
  verificationUrl: string;
  invoiceImagePngBase64: string | null;
  [kljuc: string]: unknown;
}

export interface FiskalizacijaRezultat {
  odgovor: EsirInvoiceResponse;
  /** Fiskalizacija uspjela, ali uređaj javlja sporedan problem (npr. štampač) */
  upozorenje: string | null;
}

// Odgovor je ravan (invoiceResponse) ili omotan ({ message, invoiceResponse })
// kad npr. štampač ne radi, a fiskalizacija je ipak prošla.
const izdvojiOdgovor = (
  parsed: unknown,
): { odgovor: EsirInvoiceResponse | null; poruka: string | null } => {
  if (!parsed || typeof parsed !== "object")
    return { odgovor: null, poruka: null };
  const o = parsed as Record<string, unknown>;
  const unutra = o.invoiceResponse as Record<string, unknown> | undefined;
  if (unutra && typeof unutra.invoiceNumber === "string") {
    return {
      odgovor: unutra as unknown as EsirInvoiceResponse,
      poruka: typeof o.message === "string" ? o.message : null,
    };
  }
  if (typeof o.invoiceNumber === "string") {
    return { odgovor: o as unknown as EsirInvoiceResponse, poruka: null };
  }
  return { odgovor: null, poruka: null };
};

// Poruka greške ESIR-a, uključujući .NET ValidationProblemDetails
const izdvojiGresku = (tekst: string, status: number): string => {
  try {
    const o = JSON.parse(tekst) as Record<string, unknown>;
    if (typeof o.messages === "string") return o.messages;
    if (typeof o.message === "string") return o.message;
    if (typeof o.detail === "string") return o.detail;
    if (o.errors && typeof o.errors === "object") {
      const detalji = Object.entries(o.errors as Record<string, unknown>).map(
        ([polje, p]) =>
          `${polje}: ${Array.isArray(p) ? p.join("; ") : String(p)}`,
      );
      if (detalji.length) {
        return `${typeof o.title === "string" ? `${o.title} – ` : ""}${detalji.join(" | ")}`;
      }
    }
    if (typeof o.title === "string") return o.title;
  } catch {
    /* nije JSON */
  }
  return (
    tekst.trim().slice(0, 300) || `Greška pri fiskalizaciji (HTTP ${status}).`
  );
};

/** Greška kad zahtjev uopšte nije dobio odgovor (mreža, timeout) */
export class EsirBezOdgovora extends Error {}

/**
 * POST /api/invoices. RequestId je stalan po računu (OKVIR-R<id>), pa
 * ponovni pokušaj za isti račun ESIR prepoznaje kao istu transakciju.
 */
export const izdajRacun = async (
  u: EsirUredjaj,
  body: unknown,
  requestId: string,
): Promise<FiskalizacijaRezultat> => {
  if (jeZakljucanZbogPina(u)) {
    throw new Error(
      "ESIR je zaključan poslije pogrešnih PIN-ova – unesite PIN ručno.",
    );
  }
  let res: Response;
  try {
    res = await esirFetch(
      u,
      "/api/invoices",
      {
        method: "POST",
        headers: { RequestId: requestId },
        body: JSON.stringify(body),
      },
      60000,
    );
  } catch {
    throw new EsirBezOdgovora("ESIR nije odgovorio.");
  }
  const tekst = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(tekst);
  } catch {
    parsed = null;
  }
  const { odgovor, poruka } = izdvojiOdgovor(parsed);
  // Greška štampača nije neuspjela fiskalizacija
  if (odgovor) return { odgovor, upozorenje: poruka };
  console.error("ESIR /api/invoices – odgovor greške:", tekst);
  throw new Error(izdvojiGresku(tekst, res.status));
};

/**
 * GET /api/invoices/request/:requestId – da li je fiskalizacija sa ovim
 * RequestId već urađena (kad zahtjev nije dobio odgovor). null = nije.
 * ESIR pamti samo zadnjih 100 zahtjeva.
 */
export const proveriPoRequestId = async (
  u: EsirUredjaj,
  requestId: string,
): Promise<EsirInvoiceResponse | null> => {
  const res = await esirFetch(
    u,
    `/api/invoices/request/${encodeURIComponent(requestId)}`,
    { method: "GET" },
    15000,
  );
  const tekst = await res.text();
  if (!res.ok) throw new Error(izdvojiGresku(tekst, res.status));
  if (!tekst.trim()) return null;
  try {
    return izdvojiOdgovor(JSON.parse(tekst)).odgovor;
  } catch {
    return null;
  }
};
