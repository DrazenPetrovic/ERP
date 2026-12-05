import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Save, X } from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { inputKlasa, Polje, PorukaGreska, PorukaUspjeh } from "../ui/Forma";

interface JedinicaMjere {
  id: number;
  oznaka: string;
  naziv: string;
}
interface PoreskaStopa {
  id: number;
  naziv: string;
}
interface Grupa {
  id: number;
  naziv: string;
}
interface Sifarnici {
  jediniceMjere: JedinicaMjere[];
  poreskeStope: PoreskaStopa[];
  grupe: Grupa[];
}

// Šifra se dodjeljuje automatski, cijene se postavljaju kroz kalkulaciju
const PRAZNA_FORMA = {
  naziv: "",
  jedinicaMjereId: "",
  poreskaStopaId: "",
  barkod: "",
  tip: "roba",
  grupaId: "",
  minZaliha: "",
  opis: "",
};
type Forma = typeof PRAZNA_FORMA;

const TIPOVI = [
  { value: "roba", label: "Roba" },
  { value: "usluga", label: "Usluga" },
  { value: "proizvod", label: "Proizvod" },
  { value: "materijal", label: "Materijal" },
];

export function ArtikliUnos() {
  const [sifarnici, setSifarnici] = useState<Sifarnici | null>(null);
  const [forma, setForma] = useState<Forma>(PRAZNA_FORMA);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");

  useEffect(() => {
    apiGet<Sifarnici>("/api/artikli/sifarnici")
      .then((s) => {
        setSifarnici(s);
        // Podrazumijevano: prva jedinica mjere (kom) i prva stopa (PDV 17%)
        setForma((f) => ({
          ...f,
          jedinicaMjereId: f.jedinicaMjereId || String(s.jediniceMjere[0]?.id ?? ""),
          poreskaStopaId: f.poreskaStopaId || String(s.poreskeStope[0]?.id ?? ""),
        }));
      })
      .catch((e: Error) => setGreska(e.message));
  }, []);

  const postavi = (polje: keyof Forma, vrijednost: string) =>
    setForma((f) => ({ ...f, [polje]: vrijednost }));

  // Izbori iz padajućih lista ostaju, da sledeći unos bude brži
  const ocisti = () => {
    setForma((f) => ({
      ...PRAZNA_FORMA,
      jedinicaMjereId: f.jedinicaMjereId,
      poreskaStopaId: f.poreskaStopaId,
      grupaId: f.grupaId,
      tip: f.tip,
    }));
    setGreska("");
  };

  const sacuvaj = async (e: FormEvent) => {
    e.preventDefault();
    setGreska("");
    setUspjeh("");
    if (!forma.naziv.trim()) {
      setGreska("Naziv artikla je obavezan.");
      return;
    }
    setCuvanje(true);
    try {
      const r = await apiPost<{ artikal: { id: number; sifra: string } }>("/api/artikli", forma);
      setUspjeh(`Artikal "${forma.naziv.trim()}" je sačuvan pod šifrom ${r.artikal.sifra}.`);
      ocisti();
    } catch (err) {
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  return (
    <div className="mx-auto my-auto w-3/4 rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <h1 className="text-2xl font-semibold text-brand-dark">Unos artikla</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Šifra se dodjeljuje automatski. Cijene se unose kroz kalkulaciju.
      </p>

      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      {!sifarnici && !greska && (
        <div className="mt-6 flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Učitavanje...
        </div>
      )}

      {sifarnici && (
        <form onSubmit={sacuvaj} className="mt-6 space-y-4">
          <Polje label="Naziv artikla" obavezno>
            <input
              className={inputKlasa}
              maxLength={200}
              value={forma.naziv}
              onChange={(e) => postavi("naziv", e.target.value)}
              autoFocus
            />
          </Polje>

          <div className="grid gap-4 md:grid-cols-2">
            <Polje label="Jedinica mjere" obavezno>
              <select
                className={inputKlasa}
                value={forma.jedinicaMjereId}
                onChange={(e) => postavi("jedinicaMjereId", e.target.value)}
              >
                {sifarnici.jediniceMjere.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.oznaka} – {j.naziv}
                  </option>
                ))}
              </select>
            </Polje>
            <Polje label="Poreska stopa" obavezno>
              <select
                className={inputKlasa}
                value={forma.poreskaStopaId}
                onChange={(e) => postavi("poreskaStopaId", e.target.value)}
              >
                {sifarnici.poreskeStope.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.naziv}
                  </option>
                ))}
              </select>
            </Polje>

            <Polje label="Barkod">
              <input
                className={inputKlasa}
                maxLength={50}
                value={forma.barkod}
                onChange={(e) => postavi("barkod", e.target.value)}
              />
            </Polje>
            <Polje label="Tip" obavezno>
              <select
                className={inputKlasa}
                value={forma.tip}
                onChange={(e) => postavi("tip", e.target.value)}
              >
                {TIPOVI.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Polje>

            <Polje label="Grupa">
              <select
                className={inputKlasa}
                value={forma.grupaId}
                onChange={(e) => postavi("grupaId", e.target.value)}
              >
                <option value="">— bez grupe —</option>
                {sifarnici.grupe.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.naziv}
                  </option>
                ))}
              </select>
            </Polje>
            <Polje label="Minimalna zaliha">
              <input
                className={`${inputKlasa} text-right`}
                inputMode="decimal"
                value={forma.minZaliha}
                onChange={(e) => postavi("minZaliha", e.target.value)}
              />
            </Polje>
          </div>

          <Polje label="Opis">
            <textarea
              className={inputKlasa}
              rows={3}
              maxLength={2000}
              value={forma.opis}
              onChange={(e) => postavi("opis", e.target.value)}
            />
          </Polje>

          <div className="flex justify-end gap-3 border-t border-ink-line/60 pt-5">
            <button
              type="button"
              onClick={ocisti}
              className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
            >
              <X className="h-4 w-4" /> Očisti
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
      )}
    </div>
  );
}
