import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { apiGet } from "../../utils/api";
import { cijena, km, kol } from "../../utils/brojevi";
import { MaliSpiner, PorukaGreska, inputKlasa } from "../ui/Forma";
import type { Magacin } from "../kalkulacije/obracun";

export interface PocetnoStanjeRed {
  id: number;
  godina: number;
  magacin_id: number;
  magacin: string;
  magacin_vrsta: Magacin["vrsta"];
  artikal_id: number;
  sifra: string;
  barkod: string | null;
  naziv: string;
  jedinica_mjere: string;
  kolicina: string;
  nabavna_cijena: string;
  vpc: string;
  mpc: string;
  napomena: string | null;
  nabavna_vrijednost: string;
  vp_vrijednost: string;
  mp_vrijednost: string;
}

const godine = () => {
  const g = new Date().getFullYear();
  return [g + 1, g, g - 1, g - 2, g - 3];
};

// Početna stanja su samo za pregled – upisuje ih procedura zaključenja godine
export function PocetnaStanjaPregled() {
  const [magacini, setMagacini] = useState<Magacin[]>([]);
  // "" = oba magacina
  const [magacinId, setMagacinId] = useState("");
  const [godina, setGodina] = useState(new Date().getFullYear());
  const [pretraga, setPretraga] = useState("");

  const [stavke, setStavke] = useState<PocetnoStanjeRed[]>([]);
  const [ucitavanje, setUcitavanje] = useState(true);
  const [greska, setGreska] = useState("");

  useEffect(() => {
    apiGet<{ magacini: Magacin[] }>("/api/magacini")
      .then((r) => {
        setMagacini(r.magacini);
        if (r.magacini.length === 1) setMagacinId(String(r.magacini[0].id));
      })
      .catch((e: Error) => setGreska(e.message));
  }, []);

  useEffect(() => {
    let otkazano = false;
    setUcitavanje(true);
    const p = new URLSearchParams({ godina: String(godina) });
    if (magacinId) p.set("magacinId", magacinId);
    apiGet<{ stavke: PocetnoStanjeRed[] }>(`/api/pocetna-stanja?${p}`)
      .then((r) => {
        if (otkazano) return;
        setStavke(r.stavke);
        setGreska("");
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [godina, magacinId]);

  const oba = magacinId === "";

  const filtrirane = useMemo(() => {
    const t = pretraga.trim().toLowerCase();
    if (!t) return stavke;
    return stavke.filter((s) =>
      [s.sifra, s.naziv, s.barkod].some((x) => x?.toLowerCase().includes(t)),
    );
  }, [stavke, pretraga]);

  const zbir = useMemo(
    () =>
      filtrirane.reduce(
        (z, s) => ({
          nabavna: z.nabavna + Number(s.nabavna_vrijednost),
          vp: z.vp + Number(s.vp_vrijednost),
          mp: z.mp + Number(s.mp_vrijednost),
        }),
        { nabavna: 0, vp: 0, mp: 0 },
      ),
    [filtrirane],
  );

  return (
    <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-dark">
            Početna stanja
            <MaliSpiner aktivan={ucitavanje} />
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Stanje artikala na dan 01.01.{godina}. Upisuje se automatski pri zaključenju
            prethodne godine.
          </p>
        </div>
        <span className="text-sm text-ink-muted">{filtrirane.length} artikala</span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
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
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          Godina
          <select
            className={`${inputKlasa} !w-28`}
            value={godina}
            onChange={(e) => setGodina(Number(e.target.value))}
          >
            {godine().map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        {magacini.length > 1 && (
          <div className="flex overflow-hidden rounded-lg border border-ink-line">
            {[{ id: "", naziv: "Oba" }, ...magacini.map((m) => ({ id: String(m.id), naziv: m.naziv }))].map(
              (m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMagacinId(m.id)}
                  className={`whitespace-nowrap px-4 py-2 text-sm font-medium ${
                    m.id === magacinId ? "bg-brand text-white" : "bg-white text-ink hover:bg-brand-bg"
                  }`}
                >
                  {m.naziv}
                </button>
              ),
            )}
          </div>
        )}
      </div>

      <PorukaGreska tekst={greska} />

      <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2">Šifra</th>
              <th className="px-3 py-2">Naziv</th>
              <th className="px-3 py-2">JM</th>
              {oba && <th className="px-3 py-2">Magacin</th>}
              <th className="px-3 py-2 text-right">Količina</th>
              <th className="px-3 py-2 text-right">Nabavna</th>
              <th className="px-3 py-2 text-right">Nab. vrijednost</th>
              <th className="px-3 py-2 text-right">VPC</th>
              <th className="px-3 py-2 text-right">VP vrijednost</th>
              <th className="px-3 py-2 text-right">MPC</th>
              <th className="px-3 py-2 text-right">MP vrijednost</th>
            </tr>
          </thead>
          <tbody>
            {filtrirane.map((s) => {
              const jeVP = s.magacin_vrsta === "veleprodaja";
              return (
                <tr
                  key={s.id}
                  className="border-t border-ink-line/60 text-ink hover:bg-brand-bg/60"
                  title={s.napomena ?? undefined}
                >
                  <td className="px-3 py-2 font-mono text-ink-muted">{s.sifra}</td>
                  <td className="px-3 py-2">{s.naziv}</td>
                  <td className="px-3 py-2 text-ink-muted">{s.jedinica_mjere}</td>
                  {oba && (
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                          jeVP ? "bg-brand/10 text-brand" : "bg-brand-dark/10 text-brand-dark"
                        }`}
                      >
                        {jeVP ? "VP" : "MP"}
                      </span>
                    </td>
                  )}
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{kol(s.kolicina)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cijena(s.nabavna_cijena)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(s.nabavna_vrijednost)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cijena(s.vpc)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(s.vp_vrijednost)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cijena(s.mpc)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{km(s.mp_vrijednost)}</td>
                </tr>
              );
            })}
            {!ucitavanje && filtrirane.length === 0 && !greska && (
              <tr>
                <td colSpan={oba ? 11 : 10} className="px-3 py-8 text-center text-ink-muted">
                  {stavke.length === 0
                    ? `Nema početnih stanja za ${godina}. godinu.`
                    : "Nema artikala za zadatu pretragu."}
                </td>
              </tr>
            )}
          </tbody>
          {filtrirane.length > 0 && (
            <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
              <tr>
                <td colSpan={oba ? 6 : 5} className="px-3 py-2 text-right text-ink-muted">
                  Ukupno
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{km(zbir.nabavna)}</td>
                <td />
                <td className="px-3 py-2 text-right tabular-nums">{km(zbir.vp)}</td>
                <td />
                <td className="px-3 py-2 text-right tabular-nums">{km(zbir.mp)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
