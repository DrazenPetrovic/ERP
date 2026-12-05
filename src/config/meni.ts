import { Home, Package, Users, type LucideIcon } from "lucide-react";

// Ključ stranice = <objekat>_<radnja> (vidi CLAUDE.md, "Konvencija naziva")
export type StranicaKey =
  | "pocetna"
  | "artikli_unos"
  | "artikli_pregled"
  | "partneri_unos"
  | "partneri_pregled";

export interface StavkaMenija {
  naziv: string;
  ikona: LucideIcon;
  key?: StranicaKey; // stavka bez podmenija
  podmeni?: { naziv: string; key: StranicaKey }[];
}

export const MENI: StavkaMenija[] = [
  { naziv: "Početna", ikona: Home, key: "pocetna" },
  {
    naziv: "Artikli",
    ikona: Package,
    podmeni: [
      { naziv: "Unos artikla", key: "artikli_unos" },
      { naziv: "Pregled artikala", key: "artikli_pregled" },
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
];
