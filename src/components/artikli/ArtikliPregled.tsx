import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { apiGet } from "../../utils/api";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { MaliSpiner } from "../ui/Forma";
import { uStablo, type Grupa } from "./grupe";

interface Artikal {
  id: number;
  sifra: string;
  barkod: string | null;
  naziv: string;
  vrsta_id: number;
  vrsta: string;
  jedinica_mjere: string;
  grupa: string | null;
  poreska_stopa: string;
  stopa_pdv: string;
  nabavna_cijena: string;
  veleprodajna_cijena: string;
  maloprodajna_cijena: string;
  aktivan: number;
}
interface VrstaArtikla {
  id: number;
  naziv: string;
}

const formatKM = new Intl.NumberFormat("sr-Latn-BA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const km = (v: string) => formatKM.format(Number(v));

const inputKlasa =
  "rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export function ArtikliPregled() {
  const [pretraga, setPretraga] = useState("");
  const [grupaId, setGrupaId] = useState("");
  const [vrstaId, setVrstaId] = useState("");
  const [samoAktivni, setSamoAktivni] = useState(true);

  const [grupe, setGrupe] = useState<Grupa[]>([]);
  const [vrste, setVrste] = useState<VrstaArtikla[]>([]);
  const [artikli, setArtikli] = useState<Artikal[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");

  useEffect(() => {
    apiGet<{ grupe: Grupa[]; vrste: VrstaArtikla[] }>("/api/artikli/sifarnici")
      .then((s) => {
        setGrupe(s.grupe);
        setVrste(s.vrste ?? []);
      })
      .catch(() => {}); // bez šifarnika filteri samo ostaju prazni
  }, []);

  // Otvaranje i filteri – odmah; kucanje u pretrazi – 300 ms nakon zadnjeg otkucaja
  const trazi = useOdlozeno(pretraga.trim());

  useEffect(() => {
    const params = new URLSearchParams();
    if (trazi) params.set("pretraga", trazi);
    if (grupaId) params.set("grupaId", grupaId);
    if (vrstaId) params.set("vrstaId", vrstaId);
    params.set("aktivni", samoAktivni ? "1" : "0");

    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ artikli: Artikal[]; imaJos: boolean }>(`/api/artikli?${params}`)
      .then((r) => {
        if (otkazano) return;
        setArtikli(r.artikli);
        setImaJos(r.imaJos);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [trazi, grupaId, vrstaId, samoAktivni]);

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          Pregled artikala
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {artikli.length}
          {imaJos ? "+" : ""} artikala
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} w-full pl-9`}
            placeholder="Pretraga po šifri, nazivu ili barkodu"
            value={pretraga}
            onChange={(e) => setPretraga(e.target.value)}
            autoFocus
          />
        </div>
        <select className={inputKlasa} value={grupaId} onChange={(e) => setGrupaId(e.target.value)}>
          <option value="">Sve grupe</option>
          {uStablo(grupe).map((g) => (
            <option key={g.id} value={g.id}>
              {g.putanja}
            </option>
          ))}
        </select>
        <select className={inputKlasa} value={vrstaId} onChange={(e) => setVrstaId(e.target.value)}>
          <option value="">Sve vrste</option>
          {vrste.map((v) => (
            <option key={v.id} value={v.id}>
              {v.naziv}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={samoAktivni}
            onChange={(e) => setSamoAktivni(e.target.checked)}
            className="h-4 w-4 accent-brand"
          />
          Samo aktivni
        </label>
      </div>

      {greska && (
        <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{greska}</div>
      )}
      {imaJos && (
        <div className="mt-4 rounded-lg bg-brand-bg px-4 py-3 text-sm text-ink-muted">
          Prikazano je prvih {artikli.length} artikala. Suzite pretragu da vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Šifra</th>
              <th className="px-3 py-2">Naziv</th>
              <th className="px-3 py-2">Barkod</th>
              <th className="px-3 py-2">JM</th>
              <th className="px-3 py-2">Vrsta</th>
              <th className="px-3 py-2">Grupa</th>
              <th className="px-3 py-2 text-right">PDV %</th>
              <th className="px-3 py-2 text-right">Nabavna</th>
              <th className="px-3 py-2 text-right">VP bez PDV</th>
              <th className="px-3 py-2 text-right">MP sa PDV</th>
            </tr>
          </thead>
          <tbody>
            {artikli.map((a) => (
              <tr
                key={a.id}
                className={`border-t border-ink-line/60 hover:bg-brand-bg/60 ${
                  a.aktivan ? "text-ink" : "text-ink-muted"
                }`}
              >
                <td className="whitespace-nowrap px-3 py-2 font-mono">{a.sifra}</td>
                <td className="px-3 py-2">
                  {a.naziv}
                  {!a.aktivan && (
                    <span className="ml-2 rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                      neaktivan
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-mono">{a.barkod ?? ""}</td>
                <td className="px-3 py-2">{a.jedinica_mjere}</td>
                <td className="px-3 py-2">{a.vrsta}</td>
                <td className="px-3 py-2">{a.grupa ?? ""}</td>
                <td className="px-3 py-2 text-right" title={a.poreska_stopa}>
                  {km(a.stopa_pdv)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{km(a.nabavna_cijena)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{km(a.veleprodajna_cijena)}</td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {km(a.maloprodajna_cijena)}
                </td>
              </tr>
            ))}
            {!ucitavanje && artikli.length === 0 && !greska && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-ink-muted">
                  Nema artikala za zadatu pretragu.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
