import { useMemo, useState, type FormEvent } from "react";
import { Loader2, Save } from "lucide-react";
import { apiPost, apiPut } from "../../utils/api";
import { inputKlasa, Polje, PorukaGreska } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { saPodgrupama, uStablo, type Grupa } from "./grupe";

/**
 * Unos nove grupe (grupa = null) ili izmjena postojeće.
 * nadredjenaId = predložena nadređena grupa kod unosa podgrupe.
 */
export function GrupeArtikalaModal({
  grupa,
  nadredjenaId,
  sveGrupe,
  onSacuvano,
  onZatvori,
}: {
  grupa: Grupa | null;
  nadredjenaId?: number | null;
  sveGrupe: Grupa[];
  onSacuvano: (g: Grupa) => void;
  onZatvori: () => void;
}) {
  const izmjena = grupa !== null;
  const [sifra, setSifra] = useState(grupa?.sifra ?? "");
  const [naziv, setNaziv] = useState(grupa?.naziv ?? "");
  const [nadredjena, setNadredjena] = useState(
    String(grupa?.nadredjena_id ?? nadredjenaId ?? ""),
  );
  const [aktivna, setAktivna] = useState(grupa ? Number(grupa.aktivna ?? 1) === 1 : true);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");

  // Grupa ne može ići ispod sebe ni ispod svoje podgrupe
  const ponudjene = useMemo(() => {
    const zabranjene = grupa ? saPodgrupama(sveGrupe, grupa.id) : new Set<number>();
    return uStablo(sveGrupe).filter((g) => !zabranjene.has(g.id));
  }, [sveGrupe, grupa]);

  const sacuvaj = async (e: FormEvent) => {
    e.preventDefault();
    setGreska("");
    if (!naziv.trim()) return setGreska("Naziv grupe je obavezan.");
    if (izmjena && !sifra.trim()) return setGreska("Šifra grupe je obavezna.");
    setCuvanje(true);
    const tijelo = {
      sifra: sifra.trim() || null,
      naziv: naziv.trim(),
      nadredjenaId: nadredjena ? Number(nadredjena) : null,
      aktivna,
    };
    try {
      const r = izmjena
        ? await apiPut<{ grupa: Grupa }>(`/api/grupe-artikala/${grupa.id}`, tijelo)
        : await apiPost<{ grupa: Grupa }>("/api/grupe-artikala", tijelo);
      onSacuvano(r.grupa);
    } catch (err) {
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  return (
    <Modal
      naslov={izmjena ? `Izmjena grupe – ${grupa.naziv}` : "Nova grupa artikala"}
      onZatvori={onZatvori}
      sirina="max-w-lg"
    >
      <form onSubmit={sacuvaj} className="space-y-3">
        <PorukaGreska tekst={greska} />
        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <Polje label="Naziv grupe" obavezno>
              <input
                className={inputKlasa}
                maxLength={150}
                value={naziv}
                onChange={(e) => setNaziv(e.target.value)}
                autoFocus
              />
            </Polje>
          </div>
          <Polje label="Šifra" obavezno={izmjena}>
            <input
              className={`${inputKlasa} font-mono`}
              maxLength={20}
              placeholder={izmjena ? "" : "automatski"}
              value={sifra}
              onChange={(e) => setSifra(e.target.value)}
            />
          </Polje>
        </div>
        <Polje label="Nadređena grupa">
          <select
            className={inputKlasa}
            value={nadredjena}
            onChange={(e) => setNadredjena(e.target.value)}
          >
            <option value="">— glavna grupa (bez nadređene) —</option>
            {ponudjene.map((g) => (
              <option key={g.id} value={g.id}>
                {g.putanja}
              </option>
            ))}
          </select>
        </Polje>
        {izmjena && (
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={aktivna}
              onChange={(e) => setAktivna(e.target.checked)}
            />
            Aktivna (neaktivna se ne nudi pri unosu artikla)
          </label>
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
            Sačuvaj
          </button>
        </div>
      </form>
    </Modal>
  );
}
