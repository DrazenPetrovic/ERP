// Grupe artikala – zajedničko za stranicu grupa, unos i pregled artikala

export interface Grupa {
  id: number;
  sifra: string;
  naziv: string;
  nadredjena_id: number | null;
  aktivna?: number;
  broj_artikala?: number;
}

export interface GrupaUStablu extends Grupa {
  dubina: number;
  putanja: string; // "Pića / Sokovi / Gazirani"
}

/**
 * Grupe poređane kao stablo (roditelj pa njegove podgrupe, po nazivu),
 * sa dubinom i punom putanjom. Grupa čiji roditelj nije u listi ide na vrh.
 */
export const uStablo = (grupe: Grupa[]): GrupaUStablu[] => {
  const ids = new Set(grupe.map((g) => g.id));
  const djeca = new Map<number | null, Grupa[]>();
  for (const g of grupe) {
    const roditelj = g.nadredjena_id && ids.has(g.nadredjena_id) ? g.nadredjena_id : null;
    djeca.set(roditelj, [...(djeca.get(roditelj) ?? []), g]);
  }
  const rezultat: GrupaUStablu[] = [];
  const obidji = (roditelj: number | null, dubina: number, put: string) => {
    const lista = [...(djeca.get(roditelj) ?? [])].sort((a, b) => a.naziv.localeCompare(b.naziv));
    for (const g of lista) {
      const putanja = put ? `${put} / ${g.naziv}` : g.naziv;
      rezultat.push({ ...g, dubina, putanja });
      if (dubina < 50) obidji(g.id, dubina + 1, putanja);
    }
  };
  obidji(null, 0, "");
  return rezultat;
};

/** Id grupe i svih njenih podgrupa (za zabranu izbora nadređene) */
export const saPodgrupama = (grupe: Grupa[], id: number): Set<number> => {
  const skup = new Set([id]);
  let dodato = true;
  while (dodato) {
    dodato = false;
    for (const g of grupe) {
      if (g.nadredjena_id && skup.has(g.nadredjena_id) && !skup.has(g.id)) {
        skup.add(g.id);
        dodato = true;
      }
    }
  }
  return skup;
};
