import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { MaliSpiner } from "../ui/Forma";
import { apiGet } from "../../utils/api";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { datum, km } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { RacuniDetalji } from "./RacuniDetalji";
import { nazivNacina } from "./obracunRacuna";

export type FiskalniStatus = "ceka" | "fiskalizovan" | "greska" | "bez_fiskalizacije";

interface RacunRed {
  id: number;
  vrsta_racuna: "VP" | "MP";
  broj: number;
  godina: number;
  datum_racuna: string;
  datum_valute: string;
  nacin_placanja: string;
  kupac_sifra: string | null;
  kupac: string | null;
  magacin: string;
  osnovica: string;
  iznos_pdv: string;
  za_placanje: string;
  status: "zakljucen" | "storniran";
  storno_za_id: number | null;
  storno_za: string | null;
  storniran_sa?: string | null;
  fiskalni_status: FiskalniStatus;
  fiskalni_broj: string | null;
  fiskalna_greska: string | null;
}

const inputKlasa =
  "rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

const prviUMjesecu = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

export function FiskalniZnak({
  status,
  broj,
  greska,
}: {
  status: FiskalniStatus;
  broj?: string | null;
  greska?: string | null;
}) {
  if (status === "fiskalizovan") {
    return (
      <span className="rounded bg-ok/10 px-1.5 py-0.5 font-mono text-xs text-ok" title="Fiskalni broj">
        {broj}
      </span>
    );
  }
  if (status === "bez_fiskalizacije") {
    return <span className="text-xs text-ink-muted">bez fiskalizacije</span>;
  }
  return (
    <span
      className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger"
      title={greska ?? "Još nije poslat na ESIR"}
    >
      {status === "greska" ? "greška ESIR" : "nije fiskalizovan"}
    </span>
  );
}

/**
 * Pregled računa. zaStorno = stranica "Storno računa": prikazuju se samo
 * računi koji nisu stornirani (ni storno dokumenti), a klik na red otvara
 * račun sa potvrdom storna.
 */
export function RacuniPregled({
  imaVP,
  imaMP,
  zaStorno = false,
}: {
  imaVP: boolean;
  imaMP: boolean;
  zaStorno?: boolean;
}) {
  const [vrsta, setVrsta] = useState(imaVP && imaMP ? "" : imaVP ? "VP" : "MP");
  const [datumOd, setDatumOd] = useState(prviUMjesecu());
  const [datumDo, setDatumDo] = useState("");
  const [pretraga, setPretraga] = useState("");
  const [samoNefiskalizovani, setSamoNefiskalizovani] = useState(false);
  const [status, setStatus] = useState(zaStorno ? "aktivni" : "");

  const [racuni, setRacuni] = useState<RacunRed[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");
  const [osvjezi, setOsvjezi] = useState(0);
  const [otvoren, setOtvoren] = useState<number | null>(null);

  const trazi = useOdlozeno(pretraga.trim());

  useEffect(() => {
    const params = new URLSearchParams();
    if (vrsta) params.set("vrsta", vrsta);
    if (datumOd) params.set("datumOd", datumOd);
    if (datumDo) params.set("datumDo", datumDo);
    if (trazi) params.set("pretraga", trazi);
    if (samoNefiskalizovani) params.set("fiskalni", "nefiskalizovani");
    if (status) params.set("status", status);

    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ racuni: RacunRed[]; imaJos: boolean }>(`/api/racuni?${params}`)
      .then((r) => {
        if (otkazano) return;
        setRacuni(r.racuni);
        setImaJos(r.imaJos);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [vrsta, datumOd, datumDo, trazi, samoNefiskalizovani, status, osvjezi]);

  const zbir = racuni.reduce((z, r) => z + Number(r.za_placanje), 0);

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          {zaStorno ? "Storno računa" : "Pregled računa"}
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {racuni.length}
          {imaJos ? "+" : ""} računa
        </span>
      </div>

      {zaStorno && (
        <p className="mt-2 text-sm text-ink-muted">
          Izaberite račun koji nije storniran. Stornira se uvijek cijeli račun: pravi se storno
          dokument, roba se vraća na stanje, a račun dobija status „storniran“. Storno
          fiskalizovanog računa šalje se na ESIR kao refundacija.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="rounded bg-brand px-1.5 py-0.5 font-semibold text-white">VP</span>
          veleprodaja
        </span>
        <span className="flex items-center gap-1.5">
          <span className="rounded bg-ok px-1.5 py-0.5 font-semibold text-white">MP</span>
          maloprodaja
        </span>
        {!zaStorno && (
          <>
            <span className="flex items-center gap-1.5">
              <span className="rounded bg-danger px-1.5 py-0.5 font-semibold text-white">
                STORNO
              </span>
              storno dokument (crveni red)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="line-through">12/2026</span>
              storniran račun
            </span>
          </>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} w-full pl-9`}
            placeholder="Broj računa (12/2026), fiskalni broj ili kupac"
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
        {!zaStorno && (
          <select className={inputKlasa} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Svi statusi</option>
            <option value="aktivni">Nestornirani</option>
            <option value="stornirani">Stornirani</option>
            <option value="storno">Storno dokumenti</option>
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
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand"
            checked={samoNefiskalizovani}
            onChange={(e) => setSamoNefiskalizovani(e.target.checked)}
          />
          Samo nefiskalizovani
        </label>
      </div>

      {greska && (
        <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{greska}</div>
      )}
      {imaJos && (
        <div className="mt-4 rounded-lg bg-brand-bg px-4 py-3 text-sm text-ink-muted">
          Prikazano je prvih {racuni.length} računa. Suzite pretragu da vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Broj</th>
              <th className="px-3 py-2">Datum</th>
              <th className="px-3 py-2">Kupac</th>
              <th className="px-3 py-2">Plaćanje</th>
              <th className="px-3 py-2">Valuta</th>
              <th className="px-3 py-2 text-right">Osnovica</th>
              <th className="px-3 py-2 text-right">PDV</th>
              <th className="px-3 py-2 text-right">Za plaćanje</th>
              <th className="px-3 py-2">Fiskalni</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {racuni.map((r) => {
              const storniran = r.status === "storniran";
              const jeStorno = r.storno_za_id !== null;
              const jeVP = r.vrsta_racuna === "VP";
              // VP i MP se razlikuju na prvi pogled: VP – plava traka i
              // pozadina (kao forma VP računa), MP – zelena traka.
              // Storno dokument – crvena pozadina i iznosi; stornirani
              // račun – prigušen i precrtan broj.
              const vrstaRed = jeStorno
                ? "bg-danger/10 hover:bg-danger/20"
                : jeVP
                  ? "bg-brand/10 hover:bg-brand/20"
                  : "hover:bg-ok/10";
              return (
                <tr
                  key={r.id}
                  onClick={() => setOtvoren(r.id)}
                  className={`cursor-pointer border-t border-l-4 border-ink-line/60 ${
                    jeVP ? "border-l-brand" : "border-l-ok"
                  } ${vrstaRed} ${storniran ? "text-ink-muted" : "text-ink"}`}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    <span
                      className={`mr-2 rounded px-1.5 py-0.5 font-sans text-xs font-semibold text-white ${
                        jeVP ? "bg-brand" : "bg-ok"
                      }`}
                    >
                      {r.vrsta_racuna}
                    </span>
                    <span className={storniran ? "line-through" : ""}>
                      {r.broj}/{r.godina}
                    </span>
                    {jeStorno && (
                      <span className="ml-2 rounded bg-danger px-1.5 py-0.5 font-sans text-xs font-semibold text-white">
                        STORNO
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{datum(r.datum_racuna)}</td>
                  <td className="px-3 py-2">{r.kupac ?? <span className="text-ink-muted">razni kupac</span>}</td>
                  <td className="px-3 py-2">{nazivNacina(r.nacin_placanja)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{datum(r.datum_valute)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${jeStorno ? "text-danger" : ""}`}>
                    {km(r.osnovica)}
                  </td>
                  <td className={`px-3 py-2 text-right tabular-nums ${jeStorno ? "text-danger" : ""}`}>
                    {km(r.iznos_pdv)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-medium tabular-nums ${
                      jeStorno ? "text-danger" : ""
                    }`}
                  >
                    {km(r.za_placanje)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <FiskalniZnak
                      status={r.fiskalni_status}
                      broj={r.fiskalni_broj}
                      greska={r.fiskalna_greska}
                    />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {jeStorno ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        storno {r.storno_za}
                      </span>
                    ) : storniran ? (
                      <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">
                        storniran{r.storniran_sa ? ` (${r.storniran_sa})` : ""}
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
            {!ucitavanje && racuni.length === 0 && !greska && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-ink-muted">
                  Nema računa za zadati period i pretragu.
                </td>
              </tr>
            )}
          </tbody>
          {racuni.length > 0 && (
            <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
              <tr>
                <td colSpan={7} className="px-3 py-2 text-right text-ink-muted">
                  Ukupno za plaćanje
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{km(zbir)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {otvoren !== null && (
        <RacuniDetalji
          id={otvoren}
          odmahStorno={zaStorno}
          onZatvori={() => setOtvoren(null)}
          onPromjena={() => setOsvjezi((x) => x + 1)}
        />
      )}
    </div>
  );
}
