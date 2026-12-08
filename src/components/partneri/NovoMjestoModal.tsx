import { useState, type FormEvent } from "react";
import { Loader2, Save } from "lucide-react";
import { apiPost } from "../../utils/api";
import { inputKlasa, Polje, PorukaGreska } from "../ui/Forma";
import { Modal } from "../ui/Modal";

export type Drzava = { oznaka: string; naziv: string };
export type Entitet = "RS" | "FBIH" | "BD";
export type Mjesto = {
  id: number;
  naziv: string;
  postanski_broj: string;
  drzava: string;
  entitet: Entitet | null;
};

export const NAZIV_ENTITETA: Record<Entitet, string> = {
  RS: "Republika Srpska",
  FBIH: "Federacija BiH",
  BD: "Brčko distrikt",
};

/** Dodavanje mjesta koje nema u šifarniku; vraća novo mjesto preko onSacuvano */
export function NovoMjestoModal({
  drzave,
  drzava: pocetnaDrzava,
  onSacuvano,
  onZatvori,
}: {
  drzave: Drzava[];
  drzava: string;
  onSacuvano: (m: Mjesto) => void;
  onZatvori: () => void;
}) {
  const [naziv, setNaziv] = useState("");
  const [postanskiBroj, setPostanskiBroj] = useState("");
  const [drzava, setDrzava] = useState(pocetnaDrzava);
  const [entitet, setEntitet] = useState<Entitet | "">("");
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");

  const sacuvaj = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // modal je unutar stranice sa svojom formom
    setGreska("");
    if (!naziv.trim()) return setGreska("Naziv mjesta je obavezan.");
    if (drzava === "BA" && !entitet) return setGreska("Za mjesto u BiH izaberite entitet.");
    setCuvanje(true);
    try {
      const r = await apiPost<{ mjesto: Mjesto }>("/api/mjesta", {
        naziv: naziv.trim(),
        postanskiBroj: postanskiBroj.trim(),
        drzava,
        entitet: drzava === "BA" ? entitet : null,
      });
      onSacuvano(r.mjesto);
    } catch (err) {
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  return (
    <Modal naslov="Novo mjesto" onZatvori={onZatvori} sirina="max-w-lg">
      <form onSubmit={sacuvaj} className="space-y-3">
        <PorukaGreska tekst={greska} />
        <Polje label="Država" obavezno>
          <select className={inputKlasa} value={drzava} onChange={(e) => setDrzava(e.target.value)}>
            {drzave.map((d) => (
              <option key={d.oznaka} value={d.oznaka}>
                {d.naziv}
              </option>
            ))}
          </select>
        </Polje>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <Polje label="Naziv mjesta" obavezno>
              <input
                className={inputKlasa}
                maxLength={100}
                value={naziv}
                onChange={(e) => setNaziv(e.target.value)}
                autoFocus
              />
            </Polje>
          </div>
          <Polje label="Poštanski broj">
            <input
              className={`${inputKlasa} font-mono`}
              maxLength={10}
              value={postanskiBroj}
              onChange={(e) => setPostanskiBroj(e.target.value)}
            />
          </Polje>
        </div>
        {drzava === "BA" && (
          <Polje label="Entitet" obavezno>
            <select
              className={inputKlasa}
              value={entitet}
              onChange={(e) => setEntitet(e.target.value as Entitet | "")}
            >
              <option value="">– izaberite –</option>
              {(Object.keys(NAZIV_ENTITETA) as Entitet[]).map((k) => (
                <option key={k} value={k}>
                  {NAZIV_ENTITETA[k]}
                </option>
              ))}
            </select>
          </Polje>
        )}
        <div className="flex justify-end gap-3 border-t border-ink-line/60 pt-4">
          <button
            type="button"
            onClick={onZatvori}
            className="rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
          >
            Odustani
          </button>
          <button
            type="submit"
            disabled={cuvanje}
            className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
          >
            {cuvanje ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Sačuvaj mjesto
          </button>
        </div>
      </form>
    </Modal>
  );
}
