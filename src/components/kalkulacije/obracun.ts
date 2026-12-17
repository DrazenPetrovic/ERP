// Tipovi i obračun kalkulacije za prikaz na ekranu.
// Server (procedura kalkulacije_unos) računa isto i to je konačna vrijednost.
import { round, uBroj } from "../../utils/brojevi";

export type Vrsta = "VP" | "MP";
export type ObracunPdv = "domaci" | "ino" | "bez";

export interface Artikal {
  id: number;
  sifra: string;
  barkod: string | null;
  naziv: string;
  jedinica_mjere: string;
  stopa_pdv: string;
  nabavna_cijena: string;
  veleprodajna_cijena: string;
  maloprodajna_cijena: string;
  vrsta_id?: number;
  vodi_zalihu?: number; // 0 = usluga – ne ide na kalkulaciju
  zaliha?: string; // stanje u izabranom magacinu (račun)
  prosjecna_nabavna?: string; // prosječna nabavna u magacinu računa (najniža VP osnova)
  fiskalna_oznaka?: string;
}

/** Na kalkulaciju idu samo artikli sa zalihom (roba, sirovina) */
export const imaZalihu = (a: Artikal) =>
  a.vodi_zalihu === undefined || Number(a.vodi_zalihu) === 1;

export interface Partner {
  id: number;
  sifra: string;
  naziv: string;
  tip?: "kupac" | "dobavljac" | "kupac_dobavljac";
  jib: string | null;
  pdv_broj?: string | null;
  postanski_broj?: string | null;
  mjesto: string | null;
  entitet: string | null;
  drzava?: string | null;
  pdv_obveznik: number;
  rok_placanja_dana: number;
  rabat_procenat?: string;
}

/** Ino partner = država nije BiH (dok procedura ne vraća državu: bez entiteta) */
export const jeIno = (p: Partner) =>
  p.drzava !== undefined ? (p.drzava ?? "BA") !== "BA" : p.entitet === null;

export interface Magacin {
  id: number;
  sifra: string;
  naziv: string;
  vrsta: "veleprodaja" | "maloprodaja";
}

export interface VrstaTroska {
  id: number;
  naziv: string;
}

/** Stavka robe – polja su tekst kako ih korisnik kuca */
export interface Stavka {
  kljuc: number;
  artikal: Artikal;
  kolicina: string;
  cijena: string; // fakturna cijena prije rabata
  rabat: string;
  akcijskiRabat: string;
  prodajna: string; // VPC (VP) ili MPC sa PDV-om (MP)
}

export interface StavkaTroska {
  kljuc: number;
  vrstaTroskaId: string;
  artikalId: number | null; // null = dijeli se na sve stavke
  napomena: string;
  obracunPdv: ObracunPdv;
  samoPdv: boolean; // UIO: plaća se samo PDV
  iznos: string;
  iznosPdv: string;
  pdvRucno: boolean; // korisnik je sam upisao PDV – ne računa se automatski
}

export interface RacunTroska {
  kljuc: number;
  partner: Partner;
  brojRacuna: string;
  datumRacuna: string;
  tipDokumentaKuf: string;
  stavke: StavkaTroska[];
}

export interface RedObracuna {
  stavka: Stavka;
  kolicina: number;
  stopa: number;
  fakturnaCijena: number;
  fakturnaVrijednost: number;
  troskoviPoJedinici: number;
  nabavnaCijena: number;
  nabavnaVrijednost: number;
  prodajna: number;
  prodajnaVrijednost: number;
  /** Razlika u cijeni po jedinici, bez PDV-a */
  razlika: number;
  /** Razlika u cijeni u % od nabavne */
  marzaProcenat: number | null;
}

export interface Zbir {
  bezRabata: number;
  rabat: number;
  fakturna: number;
  pdv: number;
  zaPlacanje: number;
  troskovi: number;
  troskoviPdv: number;
  troskoviZaPlacanje: number;
  nabavna: number;
  prodajna: number; // VP vrijednost ili MP vrijednost (sa PDV-om)
  prodajnaBezPdv: number;
  razlika: number;
  pdvUMpc: number;
}

export const fakturnaCijena = (
  cijena: number,
  rabat: number,
  akcijski: number,
) => round(((cijena * (100 - rabat)) / 100) * ((100 - akcijski) / 100), 4);

const n = (v: string) => {
  const x = uBroj(v);
  return Number.isFinite(x) ? x : 0;
};

/** Iznos stavke troška (bez PDV-a) koji ulazi u nabavnu cijenu */
export const iznosTroska = (t: StavkaTroska) => (t.samoPdv ? 0 : n(t.iznos));
export const pdvTroska = (t: StavkaTroska) =>
  t.obracunPdv === "bez" ? 0 : n(t.iznosPdv);
/** Ino PDV se ne plaća partneru */
export const zaPlacanjeTroska = (t: StavkaTroska) =>
  iznosTroska(t) + (t.obracunPdv === "ino" ? 0 : pdvTroska(t));

export const zbirRacuna = (r: RacunTroska) => ({
  iznos: round(
    r.stavke.reduce((z, s) => z + iznosTroska(s), 0),
    2,
  ),
  pdv: round(
    r.stavke.reduce((z, s) => z + pdvTroska(s), 0),
    2,
  ),
  zaPlacanje: round(
    r.stavke.reduce((z, s) => z + zaPlacanjeTroska(s), 0),
    2,
  ),
});

/**
 * Raspodjela troškova: vezani (artikalId) idu cijeli na svoj artikal,
 * ostali se dijele srazmjerno fakturnoj vrijednosti stavke (ako je ukupna
 * vrijednost 0 – srazmjerno količini). Isto kao procedura kalkulacije_unos.
 */
export function obracunaj(
  stavke: Stavka[],
  racuni: RacunTroska[],
  vrsta: Vrsta,
  pdvSeDuguje: boolean,
): { redovi: RedObracuna[]; zbir: Zbir } {
  const naKalkulaciji = new Set(stavke.map((s) => s.artikal.id));
  const vezani = new Map<number, number>();
  let opsti = 0;
  let troskovi = 0;
  let troskoviPdv = 0;
  let troskoviZaPlacanje = 0;

  for (const r of racuni) {
    for (const t of r.stavke) {
      const iznos = iznosTroska(t);
      troskovi += iznos;
      troskoviPdv += pdvTroska(t);
      troskoviZaPlacanje += zaPlacanjeTroska(t);
      if (t.artikalId && naKalkulaciji.has(t.artikalId)) {
        vezani.set(t.artikalId, (vezani.get(t.artikalId) ?? 0) + iznos);
      } else {
        opsti += iznos;
      }
    }
  }

  const osnove = stavke.map((s) => {
    const kolicina = n(s.kolicina);
    const fc = fakturnaCijena(n(s.cijena), n(s.rabat), n(s.akcijskiRabat));
    return { s, kolicina, fc, vrijednost: round(kolicina * fc, 2) };
  });
  const ukVrijednost = osnove.reduce((z, o) => z + o.vrijednost, 0);
  const ukKolicina = osnove.reduce((z, o) => z + o.kolicina, 0);

  const redovi: RedObracuna[] = osnove.map(
    ({ s, kolicina, fc, vrijednost }) => {
      const stopa = Number(s.artikal.stopa_pdv) || 0;
      const udio =
        opsti === 0
          ? 0
          : ukVrijednost > 0
            ? (opsti * vrijednost) / ukVrijednost
            : ukKolicina > 0
              ? (opsti * kolicina) / ukKolicina
              : 0;
      const trosak = (vezani.get(s.artikal.id) ?? 0) + udio;
      const ztJed = kolicina > 0 ? round(trosak / kolicina, 4) : 0;
      const nabavna = round(fc + ztJed, 4);
      const prodajna = n(s.prodajna);
      const prodajnaBezPdv =
        vrsta === "MP" ? prodajna / (1 + stopa / 100) : prodajna;
      const razlika = prodajnaBezPdv - nabavna;
      return {
        stavka: s,
        kolicina,
        stopa,
        fakturnaCijena: fc,
        fakturnaVrijednost: vrijednost,
        troskoviPoJedinici: ztJed,
        nabavnaCijena: nabavna,
        nabavnaVrijednost: round(kolicina * nabavna, 2),
        prodajna,
        prodajnaVrijednost: round(kolicina * prodajna, 2),
        razlika,
        marzaProcenat:
          nabavna > 0 && prodajna > 0 ? (razlika / nabavna) * 100 : null,
      };
    },
  );

  const bezRabata = round(
    osnove.reduce((z, o) => z + round(o.kolicina * n(o.s.cijena), 2), 0),
    2,
  );
  const fakturna = round(ukVrijednost, 2);
  const pdv = pdvSeDuguje
    ? round(
        redovi.reduce(
          (z, r) =>
            z + round((r.kolicina * r.fakturnaCijena * r.stopa) / 100, 2),
          0,
        ),
        2,
      )
    : 0;
  const prodajna = round(
    redovi.reduce((z, r) => z + r.prodajnaVrijednost, 0),
    2,
  );
  const prodajnaBezPdv =
    vrsta === "MP"
      ? round(
          redovi.reduce(
            (z, r) => z + round(r.prodajnaVrijednost / (1 + r.stopa / 100), 2),
            0,
          ),
          2,
        )
      : prodajna;
  troskovi = round(troskovi, 2);
  const nabavna = round(fakturna + troskovi, 2);

  return {
    redovi,
    zbir: {
      bezRabata,
      rabat: round(bezRabata - fakturna, 2),
      fakturna,
      pdv,
      zaPlacanje: round(fakturna + pdv, 2),
      troskovi,
      troskoviPdv: round(troskoviPdv, 2),
      troskoviZaPlacanje: round(troskoviZaPlacanje, 2),
      nabavna,
      prodajna,
      prodajnaBezPdv,
      razlika: round(prodajnaBezPdv - nabavna, 2),
      pdvUMpc: vrsta === "MP" ? round(prodajna - prodajnaBezPdv, 2) : 0,
    },
  };
}
