import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { MaliSpiner } from "../ui/Forma";
import { apiGet } from "../../utils/api";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { cijena, datum, km, kol } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";

interface NivelacijaRed {
  id: number;
  nivelacija_id: number;
  broj: number;
  godina: number;
  vrsta: "VP" | "MP";
  datum: string;
  magacin: string;
  artikal_sifra: string;
  artikal: string;
  jedinica_mjere: string;
  kolicina: string;
  stara_cijena: string;
  nova_cijena: string;
  pdv_stopa: string;
  razlika: string;
  napomena: string | null;
}

const inputKlasa =
  "rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

const prviUMjesecu = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

/** Pregled nivelacija – red po artiklu (stavci) */
export function NivelacijePregled() {
  const [datumOd, setDatumOd] = useState(prviUMjesecu());
  const [datumDo, setDatumDo] = useState("");
  const [pretraga, setPretraga] = useState("");
  const [redovi, setRedovi] = useState<NivelacijaRed[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");

  const trazi = useOdlozeno(pretraga.trim());

  useEffect(() => {
    const params = new URLSearchParams();
    if (datumOd) params.set("datumOd", datumOd);
    if (datumDo) params.set("datumDo", datumDo);
    if (trazi) params.set("pretraga", trazi);
    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ stavke: NivelacijaRed[]; imaJos: boolean }>(`/api/nivelacije?${params}`)
      .then((r) => {
        if (otkazano) return;
        setRedovi(r.stavke);
        setImaJos(r.imaJos);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [datumOd, datumDo, trazi]);

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          Pregled nivelacija
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {redovi.length}
          {imaJos ? "+" : ""} stavki
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} w-full pl-9`}
            placeholder="Artikal (šifra, naziv) ili broj nivelacije (3/2026)"
            value={pretraga}
            onChange={(e) => setPretraga(e.target.value)}
            autoFocus
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          od
          <DatumPolje className="w-40" value={datumOd} onChange={setDatumOd} />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          do
          <DatumPolje className="w-40" value={datumDo} onChange={setDatumDo} />
        </label>
      </div>

      {greska && (
        <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{greska}</div>
      )}
      {imaJos && (
        <div className="mt-4 rounded-lg bg-brand-bg px-4 py-3 text-sm text-ink-muted">
          Prikazano je prvih {redovi.length} stavki. Suzite pretragu da vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Broj</th>
              <th className="px-3 py-2">Datum</th>
              <th className="px-3 py-2">Magacin</th>
              <th className="px-3 py-2">Artikal</th>
              <th className="px-3 py-2 text-right">Količina</th>
              <th className="px-3 py-2 text-right">Cijena</th>
              <th className="px-3 py-2 text-right">PDV %</th>
              <th className="px-3 py-2 text-right">Razlika</th>
              <th className="px-3 py-2">Napomena</th>
            </tr>
          </thead>
          <tbody>
            {redovi.map((r) => {
              const razlika = Number(r.razlika);
              return (
                <tr key={r.id} className="border-t border-ink-line/60 text-ink hover:bg-brand-bg/60">
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    <span
                      className={`mr-1.5 rounded px-1.5 py-0.5 text-xs font-semibold ${
                        r.vrsta === "VP" ? "bg-brand/10 text-brand" : "bg-brand-dark/10 text-brand-dark"
                      }`}
                    >
                      {r.vrsta}
                    </span>
                    {r.broj}/{r.godina}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{datum(r.datum)}</td>
                  <td className="px-3 py-2">{r.magacin}</td>
                  <td className="px-3 py-2">
                    <span className="font-mono text-ink-muted">{r.artikal_sifra}</span> {r.artikal}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {kol(r.kolicina)} {r.jedinica_mjere}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    <span className="text-ink-muted">
                      {r.vrsta === "VP" ? "VPC " : "MPC "}
                      {cijena(r.stara_cijena)} →{" "}
                    </span>
                    <span className="font-semibold">{cijena(r.nova_cijena)}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(r.pdv_stopa)}</td>
                  <td
                    className={`px-3 py-2 text-right font-medium tabular-nums ${
                      razlika < 0 ? "text-danger" : razlika > 0 ? "text-ok" : ""
                    }`}
                  >
                    {km(razlika)}
                  </td>
                  <td className="px-3 py-2 text-ink-muted">{r.napomena ?? ""}</td>
                </tr>
              );
            })}
            {!ucitavanje && redovi.length === 0 && !greska && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-ink-muted">
                  Nema nivelacija za zadati period i pretragu.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
