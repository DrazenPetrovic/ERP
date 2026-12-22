// Zajednički tipovi i nazivi za modul Servis

export type VrstaUredjaja = "telefon" | "tablet" | "sat" | "racunar" | "ostalo";
export type StatusServisa = "otvoren" | "zatvoren";
export type Ishod = "popravljen" | "nije_popravljen";

export const VRSTE_UREDJAJA: { value: VrstaUredjaja; label: string }[] = [
  { value: "telefon", label: "Mobilni telefon" },
  { value: "tablet", label: "Tablet" },
  { value: "sat", label: "Pametni sat" },
  { value: "racunar", label: "Računar / laptop" },
  { value: "ostalo", label: "Ostalo" },
];

export const nazivVrste = (v: VrstaUredjaja) =>
  VRSTE_UREDJAJA.find((x) => x.value === v)?.label ?? v;

export const NAZIV_ISHODA: Record<Ishod, string> = {
  popravljen: "Popravljen",
  nije_popravljen: "Nije popravljen",
};

/** Red u pregledu (servisi_pregled) */
export interface ServisRed {
  id: number;
  godina: number;
  broj: number;
  datum_prijema: string;
  kupac_ime: string;
  kupac_telefon: string;
  vrsta_uredjaja: VrstaUredjaja;
  marka: string;
  model: string | null;
  imei: string | null;
  opis_kvara: string;
  procjena_cijene: string | null;
  rok_zavrsetka: string | null;
  status: StatusServisa;
  datum_zatvaranja: string | null;
  ishod: Ishod | null;
  cijena_usluge: string | null;
  primio: string | null;
  zatvorio: string | null;
}

/** Jedan nalog (servisi_detalji) */
export interface Servis extends ServisRed {
  kupac_email: string | null;
  oprema: string | null;
  stanje_uredjaja: string | null;
  napomena: string | null;
  izvrseni_radovi: string | null;
  ugradjeni_dijelovi: string | null;
  napomena_zatvaranja: string | null;
  created_at: string;
  zatvoreno_at: string | null;
}

export const oznakaNaloga = (s: { broj: number; godina: number }) => `${s.broj}/${s.godina}`;

export const uredjaj = (s: { marka: string; model: string | null }) =>
  [s.marka, s.model].filter(Boolean).join(" ");

/** Broj dana od prijema do danas (ili do zatvaranja) */
export const danaNaServisu = (prijem: string, kraj?: string | null) => {
  const od = new Date(`${prijem.slice(0, 10)}T00:00:00`);
  const doD = kraj ? new Date(`${kraj.slice(0, 10)}T00:00:00`) : new Date();
  doD.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((doD.getTime() - od.getTime()) / 86_400_000));
};
