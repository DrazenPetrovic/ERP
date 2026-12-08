import { useEffect, useMemo, useState } from "react";
import { CornerDownRight, FolderPlus, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { apiDelete, apiGet } from "../../utils/api";
import { inputKlasa, MaliSpiner, PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { GrupeArtikalaModal } from "./GrupeArtikalaModal";
import { uStablo, type Grupa } from "./grupe";

type Uredjivanje = { grupa: Grupa | null; nadredjenaId?: number | null } | null;

/** Grupe artikala – stablo sa unosom, izmjenom i brisanjem */
export function GrupeArtikalaPregled() {
  const [grupe, setGrupe] = useState<Grupa[]>([]);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [osvjezi, setOsvjezi] = useState(0);
  const [pretraga, setPretraga] = useState("");
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");
  const [uredjivanje, setUredjivanje] = useState<Uredjivanje>(null);
  const [zaBrisanje, setZaBrisanje] = useState<Grupa | null>(null);
  const [brisanje, setBrisanje] = useState(false);

  // Uvijek sve (i neaktivne) – neaktivne su označene
  useEffect(() => {
    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ grupe: Grupa[] }>("/api/grupe-artikala?sve=1")
      .then((r) => !otkazano && setGrupe(r.grupe))
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [osvjezi]);

  const stablo = useMemo(() => uStablo(grupe), [grupe]);
  const prikaz = useMemo(() => {
    const t = pretraga.trim().toLowerCase();
    return t
      ? stablo.filter((g) => g.putanja.toLowerCase().includes(t) || g.sifra.toLowerCase().includes(t))
      : stablo;
  }, [stablo, pretraga]);

  const imaPodgrupe = (id: number) => grupe.some((g) => g.nadredjena_id === id);

  const sacuvano = (g: Grupa) => {
    setUspjeh(`Grupa "${g.naziv}" je sačuvana.`);
    setGreska("");
    setUredjivanje(null);
    setOsvjezi((x) => x + 1);
  };

  const obrisi = async () => {
    if (!zaBrisanje) return;
    setBrisanje(true);
    setGreska("");
    try {
      await apiDelete(`/api/grupe-artikala/${zaBrisanje.id}`);
      setUspjeh(`Grupa "${zaBrisanje.naziv}" je obrisana.`);
      setOsvjezi((x) => x + 1);
    } catch (e) {
      setGreska((e as Error).message);
      setUspjeh("");
    } finally {
      setBrisanje(false);
      setZaBrisanje(null);
    }
  };

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-brand-dark">
            Grupe artikala
            <MaliSpiner aktivan={ucitavanje} />
          </h1>
          <p className="text-sm text-ink-muted">
            Grupe mogu imati podgrupe. Artikal se veže za jednu grupu.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUredjivanje({ grupa: null })}
          className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90"
        >
          <Plus className="h-4 w-4" /> Nova grupa
        </button>
      </div>

      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      <div className="relative mt-5 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          className={`${inputKlasa} pl-9`}
          placeholder="Pretraga po nazivu ili šifri"
          value={pretraga}
          onChange={(e) => setPretraga(e.target.value)}
        />
      </div>

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-brand-dark text-left text-xs uppercase tracking-wide text-white">
            <tr>
              <th className="px-3 py-2">Naziv</th>
              <th className="px-3 py-2">Šifra</th>
              <th className="px-3 py-2 text-right">Artikala</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {prikaz.map((g, i) => {
              const neaktivna = Number(g.aktivna ?? 1) !== 1;
              const filtrirano = pretraga.trim() !== "";
              return (
                <tr
                  key={g.id}
                  className={`border-t border-ink-line ${i % 2 ? "bg-brand-bg" : "bg-white"} hover:bg-brand/10 ${
                    neaktivna ? "text-ink-muted" : "text-ink"
                  }`}
                >
                  <td className="px-3 py-1.5">
                    {filtrirano ? (
                      <span className={g.dubina === 0 ? "font-semibold" : ""}>{g.putanja}</span>
                    ) : (
                      <span
                        className="flex items-center gap-1.5"
                        style={{ paddingLeft: `${g.dubina * 1.5}rem` }}
                      >
                        {g.dubina > 0 && (
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-ink-line" />
                        )}
                        <span className={g.dubina === 0 ? "font-semibold" : ""}>{g.naziv}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-ink-muted">{g.sifra}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{g.broj_artikala ?? 0}</td>
                  <td className="px-3 py-1.5">
                    {neaktivna ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        neaktivna
                      </span>
                    ) : (
                      <span className="rounded bg-ok/10 px-1.5 py-0.5 text-xs text-ok">aktivna</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => setUredjivanje({ grupa: null, nadredjenaId: g.id })}
                      className="rounded p-1.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                      title="Dodaj podgrupu"
                    >
                      <FolderPlus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setUredjivanje({ grupa: g })}
                      className="rounded p-1.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                      title="Izmijeni"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZaBrisanje(g)}
                      disabled={(g.broj_artikala ?? 0) > 0 || imaPodgrupe(g.id)}
                      className="rounded p-1.5 text-ink-muted hover:bg-danger/10 hover:text-danger disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink-muted"
                      title={
                        (g.broj_artikala ?? 0) > 0
                          ? "Grupa ima artikle – ne može se obrisati"
                          : imaPodgrupe(g.id)
                            ? "Grupa ima podgrupe – ne može se obrisati"
                            : "Obriši"
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!ucitavanje && prikaz.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-ink-muted">
                  {grupe.length === 0
                    ? "Još nema grupa. Dodajte prvu preko dugmeta \"Nova grupa\"."
                    : "Nema grupa za zadatu pretragu."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {uredjivanje && (
        <GrupeArtikalaModal
          grupa={uredjivanje.grupa}
          nadredjenaId={uredjivanje.nadredjenaId}
          sveGrupe={grupe}
          onSacuvano={sacuvano}
          onZatvori={() => setUredjivanje(null)}
        />
      )}

      {zaBrisanje && (
        <Modal naslov="Brisanje grupe" onZatvori={() => setZaBrisanje(null)} sirina="max-w-md">
          <p className="text-sm text-ink">
            Obrisati grupu <b>{zaBrisanje.naziv}</b> ({zaBrisanje.sifra})?
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setZaBrisanje(null)}
              className="rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
            >
              Odustani
            </button>
            <button
              type="button"
              onClick={obrisi}
              disabled={brisanje}
              className="flex items-center gap-2 rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white hover:bg-danger/90 disabled:opacity-60"
            >
              {brisanje ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Obriši
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
