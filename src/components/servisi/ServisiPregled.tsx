import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { inputKlasa, MaliSpiner } from "../ui/Forma";
import { DatumPolje } from "../ui/DatumPolje";
import { apiGet } from "../../utils/api";
import { danas, datum, km } from "../../utils/brojevi";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { ServisiDetalji } from "./ServisiDetalji";
import {
  danaNaServisu,
  NAZIV_ISHODA,
  oznakaNaloga,
  uredjaj,
  type ServisRed,
  type StatusServisa,
} from "./servis";

type FilterStatusa = "" | StatusServisa;

const STATUSI: { value: FilterStatusa; label: string }[] = [
  { value: "", label: "Svi" },
  { value: "otvoren", label: "Otvoreni" },
  { value: "zatvoren", label: "Zatvoreni" },
];

// Pregled servisnih naloga. zaZatvaranje: samo otvoreni nalozi, klik
// otvara nalog sa formom za zatvaranje.
export function ServisiPregled({ zaZatvaranje = false }: { zaZatvaranje?: boolean }) {
  const [status, setStatus] = useState<FilterStatusa>(zaZatvaranje ? "otvoren" : "");
  const [pretraga, setPretraga] = useState("");
  const [datumOd, setDatumOd] = useState("");
  const [datumDo, setDatumDo] = useState("");
  const [servisi, setServisi] = useState<ServisRed[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");
  const [osvjezi, setOsvjezi] = useState(0);
  const [otvoren, setOtvoren] = useState<number | null>(null);
  const trazi = useOdlozeno(pretraga.trim());

  useEffect(() => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (trazi) params.set("pretraga", trazi);
    if (datumOd) params.set("datumOd", datumOd);
    if (datumDo) params.set("datumDo", datumDo);
    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ servisi: ServisRed[]; imaJos: boolean }>(`/api/servisi?${params}`)
      .then((r) => {
        if (otkazano) return;
        setServisi(r.servisi);
        setImaJos(r.imaJos);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [status, trazi, datumOd, datumDo, osvjezi]);

  const brojOtvorenih = servisi.filter((s) => s.status === "otvoren").length;
  const naplaceno = servisi.reduce((z, s) => z + Number(s.cijena_usluge ?? 0), 0);

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          {zaZatvaranje ? "Zatvaranje servisnih naloga" : "Pregled servisa"}
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {servisi.length}
          {imaJos ? "+" : ""} naloga
          {!zaZatvaranje && brojOtvorenih > 0 && ` · otvorenih ${brojOtvorenih}`}
        </span>
      </div>
      {zaZatvaranje && (
        <p className="mt-1 text-sm text-ink-muted">
          Kliknite na nalog da upišete šta je urađeno i zatvorite ga.
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} pl-9`}
            placeholder="Broj, kupac, telefon, uređaj, IMEI"
            value={pretraga}
            onChange={(e) => setPretraga(e.target.value)}
          />
        </div>
        {!zaZatvaranje && (
          <div className="flex overflow-hidden rounded-lg border border-ink-line">
            {STATUSI.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setStatus(s.value)}
                className={`px-3 py-2 text-sm ${
                  status === s.value
                    ? "bg-brand font-medium text-white"
                    : "bg-white text-ink hover:bg-brand-bg"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          prijem od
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
          Prikazano je prvih {servisi.length} naloga. Suzite pretragu ili period da vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Broj</th>
              <th className="px-3 py-2">Prijem</th>
              <th className="px-3 py-2">Kupac</th>
              <th className="px-3 py-2">Telefon</th>
              <th className="px-3 py-2">Uređaj</th>
              <th className="px-3 py-2">Kvar</th>
              <th className="px-3 py-2 text-right">Dana</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Naplaćeno</th>
            </tr>
          </thead>
          <tbody>
            {servisi.map((s) => {
              const otv = s.status === "otvoren";
              const dana = danaNaServisu(s.datum_prijema, s.datum_zatvaranja);
              // Otvoren nalog kojem je prošao rok – crveno
              const kasni = otv && !!s.rok_zavrsetka && s.rok_zavrsetka.slice(0, 10) < danas();
              return (
                <tr
                  key={s.id}
                  onClick={() => setOtvoren(s.id)}
                  className="cursor-pointer border-t border-ink-line/60 text-ink hover:bg-brand-bg/60"
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono">{oznakaNaloga(s)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{datum(s.datum_prijema)}</td>
                  <td className="px-3 py-2">{s.kupac_ime}</td>
                  <td className="whitespace-nowrap px-3 py-2">{s.kupac_telefon}</td>
                  <td className="px-3 py-2">{uredjaj(s)}</td>
                  <td className="max-w-[280px] truncate px-3 py-2 text-ink-muted" title={s.opis_kvara}>
                    {s.opis_kvara}
                  </td>
                  <td
                    className={`px-3 py-2 text-right tabular-nums ${kasni ? "font-semibold text-danger" : ""}`}
                    title={s.rok_zavrsetka ? `Rok: ${datum(s.rok_zavrsetka)}` : undefined}
                  >
                    {dana}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {otv ? (
                      <span className="rounded bg-brand/10 px-1.5 py-0.5 text-xs text-brand">
                        otvoren
                      </span>
                    ) : s.ishod === "nije_popravljen" ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        zatvoren – {NAZIV_ISHODA.nije_popravljen.toLowerCase()}
                      </span>
                    ) : (
                      <span className="rounded bg-ok/10 px-1.5 py-0.5 text-xs text-ok">
                        zatvoren – popravljen
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {s.cijena_usluge !== null ? km(s.cijena_usluge) : ""}
                  </td>
                </tr>
              );
            })}
            {!ucitavanje && servisi.length === 0 && !greska && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-ink-muted">
                  {zaZatvaranje ? "Nema otvorenih servisnih naloga." : "Nema servisnih naloga."}
                </td>
              </tr>
            )}
          </tbody>
          {!zaZatvaranje && naplaceno > 0 && (
            <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
              <tr>
                <td colSpan={8} className="px-3 py-2 text-right text-ink-muted">
                  Ukupno naplaćeno
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{km(naplaceno)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {otvoren !== null && (
        <ServisiDetalji
          id={otvoren}
          zaZatvaranje={zaZatvaranje}
          onZatvori={() => setOtvoren(null)}
          onPromjena={() => setOsvjezi((x) => x + 1)}
        />
      )}
    </div>
  );
}
