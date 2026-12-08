// Brojevi i datumi za prikaz (srpski format: 1.234,56 i dd.mm.yyyy)

const fmt2 = new Intl.NumberFormat("sr-Latn-BA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const fmt4 = new Intl.NumberFormat("sr-Latn-BA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
// Uvijek najmanje 2 decimale (10 -> 10,00), do 3 kad ih ima (1,250 kg)
const fmt3 = new Intl.NumberFormat("sr-Latn-BA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});

/** Iznos na 2 decimale */
export const km = (v: number | string | null | undefined) => fmt2.format(Number(v ?? 0));
/** Cijena po jedinici – do 4 decimale */
export const cijena = (v: number | string | null | undefined) => fmt4.format(Number(v ?? 0));
/** Količina – 2 do 3 decimale */
export const kol = (v: number | string | null | undefined) => fmt3.format(Number(v ?? 0));

/** Tekst iz polja (dozvoljen i decimalni zarez) -> broj; neispravno = NaN */
export const uBroj = (v: string) => {
  const s = v.trim().replace(",", ".");
  return s === "" ? 0 : /^-?\d*\.?\d*$/.test(s) ? Number(s) : NaN;
};

/** Normalizuje unos za slanje na server (zarez -> tačka, ".13" -> "0.13", prazno -> "0") */
export const zaServer = (v: string) =>
  v.trim().replace(",", ".").replace(/^\./, "0.").replace(/\.$/, "") || "0";

/** Broj decimala u unosu ("0,135" -> 3) */
export const decimala = (v: string) => v.trim().replace(",", ".").split(".")[1]?.length ?? 0;

export const round = (v: number, decimala: number) => {
  const f = 10 ** decimala;
  return Math.round((v + Number.EPSILON) * f) / f;
};

/** yyyy-mm-dd -> dd.mm.yyyy */
export const datum = (v: string | null | undefined) => {
  if (!v) return "";
  const [g, m, d] = v.slice(0, 10).split("-");
  return `${d}.${m}.${g}`;
};

/** Današnji datum kao yyyy-mm-dd (lokalno vrijeme korisnika) */
export const danas = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** yyyy-mm-dd + n dana */
export const plusDana = (v: string, n: number) => {
  const d = new Date(`${v}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
