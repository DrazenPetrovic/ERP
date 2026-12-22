import {
  FileInput,
  FileOutput,
  Home,
  Package,
  Users,
  Warehouse,
  Wrench,
  type LucideIcon,
} from "lucide-react";

// Ključ stranice = <objekat>_<radnja> (vidi CLAUDE.md, "Konvencija naziva")
export type StranicaKey =
  | "pocetna"
  | "artikli_unos"
  | "artikli_pregled"
  | "grupe_artikala_pregled"
  | "partneri_unos"
  | "partneri_pregled"
  | "kartice_partnera_pregled"
  | "kalkulacije_vp_unos"
  | "kalkulacije_mp_unos"
  | "kalkulacije_pregled"
  | "transferi_unos"
  | "transferi_pregled"
  | "racuni_vp_unos"
  | "racuni_mp_unos"
  | "racuni_pregled"
  | "racuni_storno"
  | "zalihe_pregled"
  | "nivelacije_pregled"
  | "pocetna_stanja_pregled"
  | "kartice_artikala_pregled"
  | "servisi_unos"
  | "servisi_zatvaranje"
  | "servisi_pregled";

// Stavka vezana za veleprodaju/maloprodaju prikazuje se samo klijentu
// koji tu vrstu ima uključenu (okvir_master.klijenti.ima_veleprodaju / ima_maloprodaju)
// "VP_MP" = samo klijent koji ima obje vrste (npr. transfer VP → MP)
export type VrstaProdaje = "VP" | "MP" | "VP_MP";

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
  /** Grupa samo za klijente sa modulom Servis (okvir_master.klijenti.ima_servis) */
  samoServis?: boolean;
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
      { naziv: "Kartica partnera", key: "kartice_partnera_pregled" },
    ],
  },
  {
    naziv: "Ulazi",
    ikona: FileInput,
    podmeni: [
      { naziv: "Kalkulacija VP", key: "kalkulacije_vp_unos", samoZa: "VP" },
      { naziv: "Kalkulacija MP", key: "kalkulacije_mp_unos", samoZa: "MP" },
      { naziv: "Pregled kalkulacija", key: "kalkulacije_pregled" },
      { naziv: "Transfer VP → MP", key: "transferi_unos", samoZa: "VP_MP" },
      { naziv: "Pregled transfera", key: "transferi_pregled", samoZa: "VP_MP" },
    ],
  },
  {
    naziv: "Izlazi",
    ikona: FileOutput,
    podmeni: [
      { naziv: "Račun VP", key: "racuni_vp_unos", samoZa: "VP" },
      { naziv: "Račun MP", key: "racuni_mp_unos", samoZa: "MP" },
      { naziv: "Pregled računa", key: "racuni_pregled" },
      { naziv: "Storno računa", key: "racuni_storno" },
    ],
  },
  {
    naziv: "Magacin",
    ikona: Warehouse,
    podmeni: [
      { naziv: "Stanje zaliha", key: "zalihe_pregled" },
      { naziv: "Kartica artikla", key: "kartice_artikala_pregled" },
      { naziv: "Pregled nivelacija", key: "nivelacije_pregled" },
      { naziv: "Početna stanja", key: "pocetna_stanja_pregled" },
    ],
  },
  {
    naziv: "Servis",
    ikona: Wrench,
    samoServis: true,
    podmeni: [
      { naziv: "Prijem uređaja", key: "servisi_unos" },
      { naziv: "Zatvaranje naloga", key: "servisi_zatvaranje" },
      { naziv: "Pregled servisa", key: "servisi_pregled" },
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

/** Meni bez stavki za vrstu prodaje / module koje klijent nema */
export const meniZaKlijenta = (
  imaVP: boolean,
  imaMP: boolean,
  imaServis: boolean,
): StavkaMenija[] =>
  MENI.filter((s) => !s.samoServis || imaServis).map((s) =>
    s.podmeni
      ? {
          ...s,
          podmeni: s.podmeni.filter(
            (p) =>
              !p.samoZa ||
              (p.samoZa === "VP" ? imaVP : p.samoZa === "MP" ? imaMP : imaVP && imaMP),
          ),
        }
      : s,
  ).filter((s) => !s.podmeni || s.podmeni.length > 0);
