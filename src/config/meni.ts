import { FileInput, Home, Package, Users, type LucideIcon } from "lucide-react";

// Ključ stranice = <objekat>_<radnja> (vidi CLAUDE.md, "Konvencija naziva")
export type StranicaKey =
  | "pocetna"
  | "artikli_unos"
  | "artikli_pregled"
  | "grupe_artikala_pregled"
  | "partneri_unos"
  | "partneri_pregled"
  | "kalkulacije_vp_unos"
  | "kalkulacije_mp_unos"
  | "kalkulacije_pregled";

// Stavka vezana za veleprodaju/maloprodaju prikazuje se samo klijentu
// koji tu vrstu ima uključenu (okvir_master.klijenti.ima_veleprodaju / ima_maloprodaju)
export type VrstaProdaje = "VP" | "MP";

export interface StavkaPodmenija {
  naziv: string;
  key: StranicaKey;
  samoZa?: VrstaProdaje;
}

export interface StavkaMenija {
  naziv: string;
  ikona: LucideIcon;
  key?: StranicaKey; // stavka bez podmenija
  podmeni?: StavkaPodmenija[];
}

export const MENI: StavkaMenija[] = [
  { naziv: "Početna", ikona: Home, key: "pocetna" },
  {
    naziv: "Artikli",
    ikona: Package,
    podmeni: [
      { naziv: "Unos artikla", key: "artikli_unos" },
      { naziv: "Pregled artikala", key: "artikli_pregled" },
      { naziv: "Grupe artikala", key: "grupe_artikala_pregled" },
    ],
  },
  {
    naziv: "Partneri",
    ikona: Users,
    podmeni: [
      { naziv: "Unos partnera", key: "partneri_unos" },
      { naziv: "Pregled partnera", key: "partneri_pregled" },
    ],
  },
  {
    naziv: "Ulazi",
    ikona: FileInput,
    podmeni: [
      { naziv: "Kalkulacija VP", key: "kalkulacije_vp_unos", samoZa: "VP" },
      { naziv: "Kalkulacija MP", key: "kalkulacije_mp_unos", samoZa: "MP" },
      { naziv: "Pregled kalkulacija", key: "kalkulacije_pregled" },
    ],
  },
];

/** Naziv stranice za tab (iz menija) */
export const nazivStranice = (key: StranicaKey): string => {
  for (const s of MENI) {
    if (s.key === key) return s.naziv;
    const p = s.podmeni?.find((x) => x.key === key);
    if (p) return p.naziv;
  }
  return key;
};

/** Meni bez stavki za vrstu prodaje koju klijent nema */
export const meniZaKlijenta = (imaVP: boolean, imaMP: boolean): StavkaMenija[] =>
  MENI.map((s) =>
    s.podmeni
      ? {
          ...s,
          podmeni: s.podmeni.filter(
            (p) => !p.samoZa || (p.samoZa === "VP" ? imaVP : imaMP),
          ),
        }
      : s,
  ).filter((s) => !s.podmeni || s.podmeni.length > 0);
