import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { MaliSpiner } from "../ui/Forma";
import { apiGet } from "../../utils/api";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { datum, km } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { KalkulacijeDetalji } from "./KalkulacijeDetalji";

export interface KalkulacijaRed {
  id: number;
  vrsta_kalkulacije: "VP" | "MP";
  broj: number;
  godina: number;
  datum_kalkulacije: string;
  datum_fakture: string;
  datum_valute: string;
  broj_fakture: string;
  dobavljac_sifra: string;
  dobavljac: string;
  magacin: string;
  fakturna_vrijednost: string;
  iznos_pdv: string;
  za_placanje: string;
  zavisni_troskovi: string;
  nabavna_vrijednost: string;
  vp_vrijednost: string;
  mp_vrijednost: string;
  status: "zakljucena" | "stornirana";
  storno_za_id: number | null;
  storno_za: string | null;
}

const inputKlasa =
  "rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

const prviUMjesecu = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

export function KalkulacijePregled({ imaVP, imaMP }: { imaVP: boolean; imaMP: boolean }) {
  // Klijent sa samo jednom vrstom vidi samo nju
  const [vrsta, setVrsta] = useState(imaVP && imaMP ? "" : imaVP ? "VP" : "MP");
  const [datumOd, setDatumOd] = useState(prviUMjesecu());
  const [datumDo, setDatumDo] = useState("");
  const [pretraga, setPretraga] = useState("");

  const [kalkulacije, setKalkulacije] = useState<KalkulacijaRed[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");
  const [osvjezi, setOsvjezi] = useState(0);
  const [otvorena, setOtvorena] = useState<number | null>(null);

  // Otvaranje i filteri – odmah; kucanje u pretrazi – 300 ms nakon zadnjeg otkucaja
  const trazi = useOdlozeno(pretraga.trim());

  useEffect(() => {
    const params = new URLSearchParams();
    if (vrsta) params.set("vrsta", vrsta);
    if (datumOd) params.set("datumOd", datumOd);
    if (datumDo) params.set("datumDo", datumDo);
    if (trazi) params.set("pretraga", trazi);

    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ kalkulacije: KalkulacijaRed[]; imaJos: boolean }>(`/api/kalkulacije?${params}`)
      .then((r) => {
        if (otkazano) return;
        setKalkulacije(r.kalkulacije);
        setImaJos(r.imaJos);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [vrsta, datumOd, datumDo, trazi, osvjezi]);

  const zbirNabavna = kalkulacije.reduce((z, k) => z + Number(k.nabavna_vrijednost), 0);

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          Pregled kalkulacija
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {kalkulacije.length}
          {imaJos ? "+" : ""} kalkulacija
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} w-full pl-9`}
            placeholder="Pretraga po broju fakture ili dobavljaču"
            value={pretraga}
            onChange={(e) => setPretraga(e.target.value)}
            autoFocus
          />
        </div>
        {imaVP && imaMP && (
          <select className={inputKlasa} value={vrsta} onChange={(e) => setVrsta(e.target.value)}>
            <option value="">VP i MP</option>
            <option value="VP">Samo VP</option>
            <option value="MP">Samo MP</option>
          </select>
        )}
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
          Prikazano je prvih {kalkulacije.length} kalkulacija. Suzite pretragu da vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Broj</th>
              <th className="px-3 py-2">Datum</th>
              <th className="px-3 py-2">Dobavljač</th>
              <th className="px-3 py-2">Faktura</th>
              <th className="px-3 py-2">Magacin</th>
              <th className="px-3 py-2 text-right">Za plaćanje</th>
              <th className="px-3 py-2 text-right">Troškovi</th>
              <th className="px-3 py-2 text-right">Nabavna vrij.</th>
              <th className="px-3 py-2 text-right">Prodajna vrij.</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {kalkulacije.map((k) => {
              const stornirana = k.status === "stornirana";
              const jeStorno = k.storno_za_id !== null;
              return (
                <tr
                  key={k.id}
                  onClick={() => setOtvorena(k.id)}
                  className={`cursor-pointer border-t border-ink-line/60 hover:bg-brand-bg/60 ${
                    stornirana ? "text-ink-muted line-through decoration-danger/40" : "text-ink"
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    {k.vrsta_kalkulacije} {k.broj}/{k.godina}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{datum(k.datum_kalkulacije)}</td>
                  <td className="px-3 py-2">{k.dobavljac}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {k.broj_fakture}
                    <span className="ml-1 text-ink-muted">({datum(k.datum_fakture)})</span>
                  </td>
                  <td className="px-3 py-2">{k.magacin}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(k.za_placanje)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(k.zavisni_troskovi)}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">
                    {km(k.nabavna_vrijednost)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {km(k.vrsta_kalkulacije === "VP" ? k.vp_vrijednost : k.mp_vrijednost)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 no-underline">
                    {jeStorno ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        storno {k.storno_za}
                      </span>
                    ) : stornirana ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        stornirana
                      </span>
                    ) : (
                      <span className="rounded bg-ok/10 px-1.5 py-0.5 text-xs text-ok">
                        zaključena
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!ucitavanje && kalkulacije.length === 0 && !greska && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-ink-muted">
                  Nema kalkulacija za zadati period i pretragu.
                </td>
              </tr>
            )}
          </tbody>
          {kalkulacije.length > 0 && (
            <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
              <tr>
                <td colSpan={7} className="px-3 py-2 text-right text-ink-muted">
                  Ukupno nabavna vrijednost
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{km(zbirNabavna)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {otvorena !== null && (
        <KalkulacijeDetalji
          id={otvorena}
          onZatvori={() => setOtvorena(null)}
          onStornirano={() => setOsvjezi((x) => x + 1)}
        />
      )}
    </div>
  );
}
