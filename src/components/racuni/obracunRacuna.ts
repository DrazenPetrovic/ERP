// Obračun računa za prikaz na ekranu. Server (procedura racuni_unos)
// računa isto i to je konačna vrijednost – vidi zaglavlje 012_racuni.sql.
import { round, uBroj } from "../../utils/brojevi";
import type { Artikal, Vrsta } from "../kalkulacije/obracun";

export type NacinPlacanja =
  "gotovina" | "kartica" | "cek" | "virman" | "vaucer" | "ostalo";

export const NACINI_PLACANJA: { value: NacinPlacanja; label: string }[] = [
  { value: "gotovina", label: "Gotovina" },
  { value: "kartica", label: "Kartica" },
  { value: "virman", label: "Virman" },
  { value: "cek", label: "Ček" },
  { value: "vaucer", label: "Vaučer" },
  { value: "ostalo", label: "Ostalo" },
];

// VP račun: samo bezgotovinsko plaćanje (isto provjerava server)
export const NACINI_PLACANJA_VP: NacinPlacanja[] = ["virman", "kartica", "cek"];

export const naciniZaVrstu = (vrsta: "VP" | "MP") =>
  vrsta === "VP"
    ? NACINI_PLACANJA.filter((n) => NACINI_PLACANJA_VP.includes(n.value))
    : NACINI_PLACANJA;

export const nazivNacina = (n: string) =>
  NACINI_PLACANJA.find((x) => x.value === n)?.label ?? n;

/** Stavka računa – polja su tekst kako ih korisnik kuca */
export interface StavkaRacuna {
  kljuc: number;
  artikal: Artikal;
  kolicina: string;
  cijena: string; // VP: VPC bez PDV-a; MP: MPC sa PDV-om (prije rabata)
  rabat: string;
  osnova: string; // VP: cijena bez PDV-a poslije rabata (kad je operater unese)
  izvor: "rabat" | "osnova"; // VP: šta je operater unio – drugo se računa
}

/** VP: najniža dozvoljena osnova = prosječna nabavna (inače nabavna artikla) */
export const najnizaOsnova = (a: Artikal) =>
  Number(a.prosjecna_nabavna ?? a.nabavna_cijena) || 0;

export interface RedRacuna {
  stavka: StavkaRacuna;
  kolicina: number;
  stopa: number;
  rabat: number; // % (VP: izračunat iz osnove ako je unesena osnova)
  cijenaBezPdv: number; // poslije rabata
  cijenaSaPdv: number; // poslije rabata, 2 decimale (ide na ESIR)
  bruto: number; // vrijednost sa PDV-om prije rabata
  osnovica: number;
  pdv: number;
  iznos: number;
}

const n = (v: string) => {
  const x = uBroj(v);
  return Number.isFinite(x) ? x : 0;
};

export function obracunajStavku(s: StavkaRacuna, vrsta: Vrsta): RedRacuna {
  const kolicina = n(s.kolicina);
  const c = n(s.cijena);
  let r = n(s.rabat);
  const stopa = Number(s.artikal.stopa_pdv) || 0;
  let cijenaBezPdv: number;
  let cijenaSaPdv: number;
  let brutoJed: number;
  if (vrsta === "VP" && s.izvor === "osnova") {
    // Unesena osnova; rabat se računa iz nje (isto kao procedura)
    cijenaBezPdv = round(n(s.osnova), 4);
    r = c > 0 ? round(((c - cijenaBezPdv) * 100) / c, 2) : 0;
    cijenaSaPdv = round((cijenaBezPdv * (100 + stopa)) / 100, 2);
    brutoJed = round((c * (100 + stopa)) / 100, 2);
  } else if (vrsta === "VP") {
    cijenaBezPdv = round((c * (100 - r)) / 100, 4);
    cijenaSaPdv = round((cijenaBezPdv * (100 + stopa)) / 100, 2);
    brutoJed = round((c * (100 + stopa)) / 100, 2);
  } else {
    cijenaSaPdv = round((c * (100 - r)) / 100, 2);
    cijenaBezPdv = round((cijenaSaPdv * 100) / (100 + stopa), 4);
    brutoJed = round(c, 2);
  }
  const iznos = round(kolicina * cijenaSaPdv, 2);
  const osnovica = round((iznos * 100) / (100 + stopa), 2);
  return {
    stavka: s,
    kolicina,
    stopa,
    rabat: r,
    cijenaBezPdv,
    cijenaSaPdv,
    bruto: round(kolicina * brutoJed, 2),
    osnovica,
    pdv: round(iznos - osnovica, 2),
    iznos,
  };
}

export function obracunajRacun(stavke: StavkaRacuna[], vrsta: Vrsta) {
  const redovi = stavke.map((s) => obracunajStavku(s, vrsta));
  const zbir = (f: (r: RedRacuna) => number) =>
    round(
      redovi.reduce((z, r) => z + f(r), 0),
      2,
    );
  const bruto = zbir((r) => r.bruto);
  const iznos = zbir((r) => r.iznos);
  return {
    redovi,
    zbir: {
      bezRabata: bruto,
      rabat: Math.max(round(bruto - iznos, 2), 0),
      osnovica: zbir((r) => r.osnovica),
      pdv: zbir((r) => r.pdv),
      zaPlacanje: iznos,
    },
  };
}
