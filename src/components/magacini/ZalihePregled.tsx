import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { apiGet } from "../../utils/api";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { cijena, km, kol } from "../../utils/brojevi";
import { MaliSpiner, PorukaGreska, inputKlasa } from "../ui/Forma";
import { uStablo, type Grupa } from "../artikli/grupe";

interface ZalihaRed {
  id: number;
  sifra: string;
  barkod: string | null;
  naziv: string;
  jedinica_mjere: string;
  grupa: string | null;
  stopa_pdv: string;
  min_zaliha: string | null;
  veleprodajna_cijena: string;
  maloprodajna_cijena: string;
  // nema ih ako klijent nema tu vrstu prodaje
  vp_kolicina?: string;
  mp_kolicina?: string;
  vp_nabavna_vrijednost?: string;
  mp_nabavna_vrijednost?: string;
  vp_prodajna_vrijednost?: string;
  mp_prodajna_vrijednost?: string;
}

type Filter = "svi" | "na_stanju" | "minus" | "ispod_minimuma";

const FILTERI: { value: Filter; label: string }[] = [
  { value: "na_stanju", label: "Samo na stanju" },
  { value: "svi", label: "Svi artikli" },
  { value: "minus", label: "U minusu" },
  { value: "ispod_minimuma", label: "Ispod minimalne zalihe" },
];

const TH = "px-3 py-2";
const TD = "px-3 py-1.5";

// Kolona "Stanje" uvijek istom bojom (i kad je 0); crveno samo minus
const klasaKolicine = (v: number) =>
  `bg-brand/5 font-semibold ${v < 0 ? "text-danger" : "text-brand"}`;

/**
 * Trenutno stanje artikala u veleprodajnom i maloprodajnom magacinu,
 * jedan red po artiklu. Vrijednosti: nabavna (po prosječnoj nabavnoj),
 * VP po VPC bez PDV-a, MP po MPC sa PDV-om.
 */
export function ZalihePregled({ imaVP, imaMP }: { imaVP: boolean; imaMP: boolean }) {
  const [pretraga, setPretraga] = useState("");
  const [filter, setFilter] = useState<Filter>("na_stanju");
  const [grupaId, setGrupaId] = useState("");
  const [grupe, setGrupe] = useState<Grupa[]>([]);

  const [artikli, setArtikli] = useState<ZalihaRed[]>([]);
  const [imaJos, setImaJos] = useState(false);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");

  const trazi = useOdlozeno(pretraga.trim());

  useEffect(() => {
    apiGet<{ grupe: Grupa[] }>("/api/artikli/sifarnici")
      .then((s) => setGrupe(s.grupe))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const p = new URLSearchParams({ filter });
    if (trazi) p.set("pretraga", trazi);
    if (grupaId) p.set("grupaId", grupaId);
    let otkazano = false;
    setUcitavanje(true);
    apiGet<{ artikli: ZalihaRed[]; imaJos: boolean }>(`/api/magacini/zalihe?${p}`)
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
  }, [trazi, filter, grupaId]);

  const zbir = useMemo(() => {
    const s = (f: (r: ZalihaRed) => string | undefined) =>
      artikli.reduce((z, r) => z + Number(f(r) ?? 0), 0);
    return {
      vpNabavna: s((r) => r.vp_nabavna_vrijednost),
      vpProdajna: s((r) => r.vp_prodajna_vrijednost),
      mpNabavna: s((r) => r.mp_nabavna_vrijednost),
      mpProdajna: s((r) => r.mp_prodajna_vrijednost),
    };
  }, [artikli]);

  // VP + MP: 2 grupe kolona; jedna vrsta: samo njene kolone
  const kolonaVP = imaVP ? 4 : 0;
  const kolonaMP = imaMP ? 4 : 0;

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand-dark">
          Stanje zaliha
          <MaliSpiner aktivan={ucitavanje} />
        </h1>
        <span className="text-sm text-ink-muted">
          {artikli.length}
          {imaJos ? "+" : ""} artikala
        </span>
      </div>

      {/* Zbirne vrijednosti */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {imaVP && (
          <div className="rounded-xl border border-ink-line/60 bg-brand-bg/60 px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Veleprodajni magacin
            </div>
            <div className="mt-1 flex flex-wrap gap-x-6 text-sm text-ink">
              <span>
                Nabavna: <b className="tabular-nums">{km(zbir.vpNabavna)}</b>
              </span>
              <span>
                VP vrijednost: <b className="tabular-nums">{km(zbir.vpProdajna)}</b>
              </span>
            </div>
          </div>
        )}
        {imaMP && (
          <div className="rounded-xl border border-ink-line/60 bg-brand-bg/60 px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Maloprodajni magacin
            </div>
            <div className="mt-1 flex flex-wrap gap-x-6 text-sm text-ink">
              <span>
                Nabavna: <b className="tabular-nums">{km(zbir.mpNabavna)}</b>
              </span>
              <span>
                MP vrijednost: <b className="tabular-nums">{km(zbir.mpProdajna)}</b>
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} pl-9`}
            placeholder="Pretraga po šifri, nazivu ili barkodu"
            value={pretraga}
            onChange={(e) => setPretraga(e.target.value)}
            autoFocus
          />
        </div>
        <select
          className={`${inputKlasa} w-auto`}
          value={grupaId}
          onChange={(e) => setGrupaId(e.target.value)}
        >
          <option value="">Sve grupe</option>
          {uStablo(grupe).map((g) => (
            <option key={g.id} value={g.id}>
              {g.putanja}
            </option>
          ))}
        </select>
        <select
          className={`${inputKlasa} w-auto`}
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
        >
          {FILTERI.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      <PorukaGreska tekst={greska} />
      {imaJos && (
        <div className="mt-4 rounded-lg bg-brand-bg px-4 py-3 text-sm text-ink-muted">
          Prikazano je prvih {artikli.length} artikala (i zbir je samo za njih). Suzite pretragu da
          vidite ostale.
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className={TH} rowSpan={2}>
                Šifra
              </th>
              <th className={TH} rowSpan={2}>
                Artikal
              </th>
              <th className={TH} rowSpan={2}>
                JM
              </th>
              {imaVP && (
                <th className={`${TH} border-l border-ink-line/60 text-center`} colSpan={4}>
                  Veleprodaja
                </th>
              )}
              {imaMP && (
                <th className={`${TH} border-l border-ink-line/60 text-center`} colSpan={4}>
                  Maloprodaja
                </th>
              )}
            </tr>
            <tr>
              {imaVP && (
                <>
                  <th className={`${TH} border-l border-ink-line/60 bg-brand/10 text-right text-brand`}>Stanje</th>
                  <th className={`${TH} text-right`}>VPC</th>
                  <th className={`${TH} text-right`}>Nabavna vrij.</th>
                  <th className={`${TH} text-right`}>VP vrij.</th>
                </>
              )}
              {imaMP && (
                <>
                  <th className={`${TH} border-l border-ink-line/60 bg-brand/10 text-right text-brand`}>Stanje</th>
                  <th className={`${TH} text-right`}>MPC</th>
                  <th className={`${TH} text-right`}>Nabavna vrij.</th>
                  <th className={`${TH} text-right`}>MP vrij.</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {artikli.map((a) => {
              const vp = Number(a.vp_kolicina ?? 0);
              const mp = Number(a.mp_kolicina ?? 0);
              const ispodMin =
                a.min_zaliha !== null && vp + mp < Number(a.min_zaliha);
              return (
                <tr key={a.id} className="border-t border-ink-line/60 hover:bg-brand-bg/60">
                  <td className={`${TD} font-mono text-ink-muted`}>{a.sifra}</td>
                  <td className={TD}>
                    <span className="text-ink">{a.naziv}</span>
                    {a.grupa && <span className="ml-2 text-xs text-ink-muted">{a.grupa}</span>}
                    {ispodMin && (
                      <span
                        className="ml-2 rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger"
                        title={`Minimalna zaliha ${kol(a.min_zaliha)}`}
                      >
                        ispod minimuma
                      </span>
                    )}
                  </td>
                  <td className={TD}>{a.jedinica_mjere}</td>
                  {imaVP && (
                    <>
                      <td
                        className={`${TD} border-l border-ink-line/60 text-right tabular-nums ${klasaKolicine(vp)}`}
                      >
                        {kol(vp)}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {cijena(a.veleprodajna_cijena)}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {km(a.vp_nabavna_vrijednost)}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {km(a.vp_prodajna_vrijednost)}
                      </td>
                    </>
                  )}
                  {imaMP && (
                    <>
                      <td
                        className={`${TD} border-l border-ink-line/60 text-right tabular-nums ${klasaKolicine(mp)}`}
                      >
                        {kol(mp)}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {cijena(a.maloprodajna_cijena)}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {km(a.mp_nabavna_vrijednost)}
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {km(a.mp_prodajna_vrijednost)}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
            {!ucitavanje && artikli.length === 0 && !greska && (
              <tr>
                <td colSpan={3 + kolonaVP + kolonaMP} className="px-3 py-8 text-center text-ink-muted">
                  Nema artikala za zadati filter.
                </td>
              </tr>
            )}
          </tbody>
          {artikli.length > 0 && (
            <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
              <tr>
                <td colSpan={3} className="px-3 py-2 text-right text-ink-muted">
                  Ukupno
                </td>
                {imaVP && (
                  <>
                    <td colSpan={2} className="border-l border-ink-line/60" />
                    <td className="px-3 py-2 text-right tabular-nums">{km(zbir.vpNabavna)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{km(zbir.vpProdajna)}</td>
                  </>
                )}
                {imaMP && (
                  <>
                    <td colSpan={2} className="border-l border-ink-line/60" />
                    <td className="px-3 py-2 text-right tabular-nums">{km(zbir.mpNabavna)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{km(zbir.mpProdajna)}</td>
                  </>
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
