import { useEffect, useState } from "react";
import { MaliSpiner } from "../ui/Forma";
import { apiGet } from "../../utils/api";
import { datum, km } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { TransferiDetalji } from "./TransferiDetalji";

interface TransferRed {
  id: number;
  broj: number;
  godina: number;
  datum: string;
  iz_magacin: string;
  u_magacin: string;
  nabavna_vrijednost: string;
  vp_vrijednost: string;
  mp_vrijednost: string;
  broj_stavki: number;
  status: "zakljucen" | "storniran";
  storno_za_id: number | null;
  storno_za: string | null;
}

const prviUMjesecu = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

export function TransferiPregled() {
  const [datumOd, setDatumOd] = useState(prviUMjesecu());
  const [datumDo, setDatumDo] = useState("");
  const [transferi, setTransferi] = useState<TransferRed[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");
  const [osvjezi, setOsvjezi] = useState(0);
  const [otvoren, setOtvoren] = useState<number | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (datumOd) params.set("datumOd", datumOd);
    if (datumDo) params.set("datumDo", datumDo);
    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ transferi: TransferRed[]; imaJos: boolean }>(`/api/transferi?${params}`)
      .then((r) => {
        if (otkazano) return;
        setTransferi(r.transferi);
        setImaJos(r.imaJos);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [datumOd, datumDo, osvjezi]);

  const zbir = (k: "nabavna_vrijednost" | "mp_vrijednost") =>
    transferi.reduce((z, t) => z + Number(t[k]), 0);

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          Pregled transfera
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {transferi.length}
          {imaJos ? "+" : ""} transfera
        </span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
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
          Prikazano je prvih {transferi.length} transfera. Suzite period da vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Broj</th>
              <th className="px-3 py-2">Datum</th>
              <th className="px-3 py-2">Iz magacina</th>
              <th className="px-3 py-2">U magacin</th>
              <th className="px-3 py-2 text-right">Stavki</th>
              <th className="px-3 py-2 text-right">Nabavna vrij.</th>
              <th className="px-3 py-2 text-right">MP vrij.</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {transferi.map((t) => {
              const storniran = t.status === "storniran";
              return (
                <tr
                  key={t.id}
                  onClick={() => setOtvoren(t.id)}
                  className={`cursor-pointer border-t border-ink-line/60 hover:bg-brand-bg/60 ${
                    storniran ? "text-ink-muted" : "text-ink"
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    {t.broj}/{t.godina}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{datum(t.datum)}</td>
                  <td className="px-3 py-2">{t.iz_magacin}</td>
                  <td className="px-3 py-2">{t.u_magacin}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{t.broj_stavki}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(t.nabavna_vrijednost)}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">
                    {km(t.mp_vrijednost)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {t.storno_za_id !== null ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        storno {t.storno_za}
                      </span>
                    ) : storniran ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        storniran
                      </span>
                    ) : (
                      <span className="rounded bg-ok/10 px-1.5 py-0.5 text-xs text-ok">
                        zaključen
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!ucitavanje && transferi.length === 0 && !greska && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-ink-muted">
                  Nema transfera za zadati period.
                </td>
              </tr>
            )}
          </tbody>
          {transferi.length > 0 && (
            <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
              <tr>
                <td colSpan={5} className="px-3 py-2 text-right text-ink-muted">
                  Ukupno
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{km(zbir("nabavna_vrijednost"))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{km(zbir("mp_vrijednost"))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {otvoren !== null && (
        <TransferiDetalji
          id={otvoren}
          onZatvori={() => setOtvoren(null)}
          onPromjena={() => setOsvjezi((x) => x + 1)}
        />
      )}
    </div>
  );
}
