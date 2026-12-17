import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  Boxes,
  CreditCard,
  Package,
  TrendingDown,
  TrendingUp,
  Undo2,
  Wallet,
} from "lucide-react";
import { apiGet } from "../../utils/api";
import { cijena, datum, km, kol } from "../../utils/brojevi";
import { MaliSpiner, PorukaGreska, inputKlasa } from "../ui/Forma";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import { NaslovKolone, Plocica, RekapStavka, godineKartice as godine } from "../ui/Kartica";
import { imaZalihu, type Artikal, type Magacin } from "../kalkulacije/obracun";

type MagacinVrsta = Magacin["vrsta"];

interface KarticaArtikal {
  id: number;
  sifra: string;
  barkod: string | null;
  naziv: string;
  jedinica_mjere: string;
  stopa_pdv: string;
  nabavna_cijena: string;
  veleprodajna_cijena: string;
  maloprodajna_cijena: string;
}

interface Zaliha {
  magacin_id: number;
  magacin: string;
  magacin_vrsta: MagacinVrsta;
  kolicina: string;
  prosjecna_nabavna: string;
}

// Jedan red kartice – vidi proceduru kartice_artikala_pregled
interface KarticaStavka {
  rb: number;
  vrsta_dokumenta: "DONOS" | "PS" | "KALK" | "RAC" | "TRAN" | "NIV";
  dokument_id: number | null;
  stavka_id: number | null;
  magacin_id: number;
  magacin: string;
  magacin_vrsta: MagacinVrsta;
  datum: string;
  dokument: string;
  partner: string | null;
  ulaz: string;
  izlaz: string;
  nabavna_cijena: string | null;
  vpc: string | null;
  mpc: string | null;
  storno: number;
  stornirana: number;
  saldo: number;
  saldo_magacina: number;
}

interface Kartica {
  artikal: KarticaArtikal;
  zalihe: Zaliha[];
  stavke: KarticaStavka[];
}

const ucitajArtikle = (tekst: string) => {
  const p = new URLSearchParams({ aktivni: "1" });
  if (tekst) p.set("pretraga", tekst);
  return apiGet<{ artikli: Artikal[] }>(`/api/artikli?${p}`).then((r) =>
    r.artikli.filter(imaZalihu).slice(0, 50),
  );
};

export function KarticeArtikalaPregled() {
  const [magacini, setMagacini] = useState<Magacin[]>([]);
  // "" = oba magacina
  const [magacinId, setMagacinId] = useState<string>("");
  const [godina, setGodina] = useState(new Date().getFullYear());
  const [artikal, setArtikal] = useState<Artikal | null>(null);
  const [traziUcitava, setTraziUcitava] = useState(false);

  const [kartica, setKartica] = useState<Kartica | null>(null);
  const [ucitavanje, setUcitavanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [najnovijePrvo, setNajnovijePrvo] = useState(true);

  useEffect(() => {
    apiGet<{ magacini: Magacin[] }>("/api/magacini")
      .then((r) => {
        setMagacini(r.magacini);
        // Klijent sa jednim magacinom odmah gleda samo njega
        if (r.magacini.length === 1) setMagacinId(String(r.magacini[0].id));
      })
      .catch((e: Error) => setGreska(e.message));
  }, []);

  useEffect(() => {
    if (!artikal) {
      setKartica(null);
      return;
    }
    let otkazano = false;
    setUcitavanje(true);
    setGreska("");
    const p = new URLSearchParams({ godina: String(godina) });
    if (magacinId) p.set("magacinId", magacinId);
    apiGet<Kartica>(`/api/kartice/artikli/${artikal.id}?${p}`)
      .then((r) => !otkazano && setKartica(r))
      .catch((e: Error) => {
        if (otkazano) return;
        setKartica(null);
        setGreska(e.message);
      })
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [artikal, godina, magacinId]);

  const oba = magacinId === "";
  const stavke = kartica?.stavke ?? [];
  const prikaz = useMemo(
    () => (najnovijePrvo ? [...stavke].reverse() : stavke),
    [stavke, najnovijePrvo],
  );

  // Količinski pregled perioda
  const kolicine = useMemo(() => {
    let pocetno = 0;
    let ulaz = 0;
    let izlaz = 0;
    for (const s of stavke) {
      if (s.vrsta_dokumenta === "PS" || s.vrsta_dokumenta === "DONOS") pocetno += Number(s.ulaz);
      else {
        ulaz += Number(s.ulaz);
        izlaz += Number(s.izlaz);
      }
    }
    return { pocetno, ulaz, izlaz, stanje: stavke.length ? stavke[stavke.length - 1].saldo : 0 };
  }, [stavke]);

  const brojevi = useMemo(
    () => ({
      ulaza: stavke.filter((s) => s.vrsta_dokumenta === "KALK" && s.storno === 0).length,
      storno: stavke.filter((s) => s.storno === 1).length,
      izlaza: stavke.filter((s) => Number(s.izlaz) !== 0).length,
    }),
    [stavke],
  );

  // Finansijski pregled: trenutne zalihe × cijene
  const finansije = useMemo(() => {
    const z = kartica?.zalihe ?? [];
    const a = kartica?.artikal;
    const ukKol = z.reduce((s, x) => s + Number(x.kolicina), 0);
    const nabVrijednost = z.reduce((s, x) => s + Number(x.kolicina) * Number(x.prosjecna_nabavna), 0);
    const vpKol = z.filter((x) => x.magacin_vrsta === "veleprodaja").reduce((s, x) => s + Number(x.kolicina), 0);
    const mpKol = z.filter((x) => x.magacin_vrsta === "maloprodaja").reduce((s, x) => s + Number(x.kolicina), 0);
    return {
      ukKol,
      prosjecnaNabavna: ukKol > 0 ? nabVrijednost / ukKol : Number(z[0]?.prosjecna_nabavna ?? 0),
      nabVrijednost,
      vpc: Number(a?.veleprodajna_cijena ?? 0),
      mpc: Number(a?.maloprodajna_cijena ?? 0),
      vpVrijednost: vpKol * Number(a?.veleprodajna_cijena ?? 0),
      mpVrijednost: mpKol * Number(a?.maloprodajna_cijena ?? 0),
      imaVP: z.some((x) => x.magacin_vrsta === "veleprodaja"),
      imaMP: z.some((x) => x.magacin_vrsta === "maloprodaja"),
    };
  }, [kartica]);

  const jm = kartica?.artikal.jedinica_mjere ?? "";

  return (
    <div className="space-y-4">
      {/* Naslov; izabrani artikal na sredini */}
      <div className="relative flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10">
          <Package className="h-5 w-5 text-brand" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-brand-dark">
            Kartica artikla
            <MaliSpiner aktivan={ucitavanje} />
          </h1>
          <p className="text-xs text-ink-muted">Ulazi, izlazi i stanje artikla po magacinu</p>
        </div>
        {kartica && (
          <div className="pointer-events-none absolute left-1/2 hidden max-w-[45%] -translate-x-1/2 text-center lg:block">
            <div className="truncate text-2xl font-bold text-ink">{kartica.artikal.naziv}</div>
            <div className="text-xs text-ink-muted">
              Šifra: {kartica.artikal.sifra}
              {jm ? ` · ${jm}` : ""}
              {kartica.artikal.barkod ? ` · ${kartica.artikal.barkod}` : ""}
            </div>
          </div>
        )}
      </div>

      {/* Filteri + rekapitulacija */}
      <div className="flex flex-col items-stretch gap-3 lg:flex-row">
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 rounded-2xl border border-ink-line/60 bg-white p-2.5 shadow-sm lg:w-[55%]">
          <div className="min-w-[240px] flex-1">
            <PretragaIzbor<Artikal>
              izabrano={artikal}
              oznaka={(a) => `${a.sifra} · ${a.naziv}`}
              ucitaj={ucitajArtikle}
              prikaz={(a) => (
                <div>
                  <div className="font-medium text-ink">{a.naziv}</div>
                  <div className="text-xs text-ink-muted">
                    Šifra: {a.sifra} · {a.jedinica_mjere}
                    {a.barkod ? ` · ${a.barkod}` : ""}
                  </div>
                </div>
              )}
              onIzbor={setArtikal}
              onUcitavanje={setTraziUcitava}
              placeholder="Pretraži artikal (šifra, naziv, barkod)…"
              autoFocus
            />
          </div>
          <MaliSpiner aktivan={traziUcitava} />
          <select
            className={`${inputKlasa} !w-24`}
            value={godina}
            onChange={(e) => setGodina(Number(e.target.value))}
            title="Godina"
          >
            {godine().map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          {magacini.length > 1 && (
            <div className="flex overflow-hidden rounded-lg border border-ink-line">
              {[{ id: "", naziv: "Oba" }, ...magacini.map((m) => ({ id: String(m.id), naziv: m.naziv }))].map(
                (m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMagacinId(m.id)}
                    className={`whitespace-nowrap px-3 py-2 text-sm font-medium ${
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

        {kartica && stavke.length > 0 && (
          <div className="flex flex-1 flex-wrap items-center gap-2 rounded-2xl border border-ink-line/60 bg-white p-2.5 shadow-sm">
            <RekapStavka
              ikona={<TrendingUp className="h-4 w-4 text-ok" />}
              broj={brojevi.ulaza}
              naziv="Ulaza (kalkulacije)"
              boja="bg-ok/10"
            />
            <RekapStavka
              ikona={<TrendingDown className="h-4 w-4 text-danger" />}
              broj={brojevi.izlaza}
              naziv="Izlaza"
              boja="bg-danger/10"
            />
            <RekapStavka
              ikona={<Undo2 className="h-4 w-4 text-danger" />}
              broj={brojevi.storno}
              naziv="Storno"
              boja="bg-danger/10"
            />
          </div>
        )}
      </div>

      <PorukaGreska tekst={greska} />

      {!artikal && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-ink-line/60 bg-white py-20 text-ink-line shadow-sm">
          <Package className="h-7 w-7" />
          <p className="text-sm text-ink-muted">Izaberite artikal da biste prikazali karticu.</p>
        </div>
      )}

      {kartica && (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          {/* Količinsko stanje */}
          <div className="flex w-full shrink-0 flex-col gap-3 xl:w-60">
            <NaslovKolone>Količinsko stanje {godina}</NaslovKolone>
            <Plocica
              ikona={<Package className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={`${kol(kolicine.pocetno)} ${jm}`}
              naziv="Početno stanje / donos"
            />
            <Plocica
              ikona={<TrendingUp className="h-4 w-4 text-ok" />}
              boja="bg-ok/10"
              vrijednost={`${kol(kolicine.ulaz)} ${jm}`}
              naziv="Zaduženje (ulaz)"
            />
            <Plocica
              ikona={<TrendingDown className="h-4 w-4 text-danger" />}
              boja="bg-danger/10"
              vrijednost={`${kol(kolicine.izlaz)} ${jm}`}
              naziv="Razduženje (izlaz)"
            />
            <Plocica
              ikona={<Boxes className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={`${kol(kolicine.stanje)} ${jm}`}
              naziv="Saldo količinski"
              prazno={kolicine.stanje === 0}
            />
            {oba &&
              kartica.zalihe.map((z) => (
                <div
                  key={z.magacin_id}
                  className="flex items-center justify-between rounded-xl bg-white px-4 py-2 text-sm shadow-sm ring-1 ring-ink-line/60"
                >
                  <span className="text-ink-muted">{z.magacin}</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {kol(z.kolicina)} {jm}
                  </span>
                </div>
              ))}
          </div>

          {/* Tabela */}
          <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-ink-line/60 bg-white shadow-sm">
            {stavke.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-20 text-ink-line">
                <CreditCard className="h-7 w-7" />
                <p className="text-sm text-ink-muted">
                  Nema prometa za ovaj artikal u {godina}. godini.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-3 py-2.5 text-right">Rb</th>
                      <th className="px-3 py-2.5">Datum</th>
                      <th className="px-3 py-2.5">Dokument</th>
                      <th className="px-3 py-2.5">Partner</th>
                      {oba && <th className="px-3 py-2.5">Magacin</th>}
                      <th className="px-3 py-2.5 text-right">Ulaz</th>
                      <th className="px-3 py-2.5 text-right">Izlaz</th>
                      <th className="px-3 py-2.5 text-right">Stanje</th>
                      <th className="px-3 py-2.5 text-right">Nabavna</th>
                      <th className="px-3 py-2.5 text-right">VPC / MPC</th>
                      <th className="px-1 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setNajnovijePrvo((x) => !x)}
                          title={najnovijePrvo ? "Najnovije prvo – klik za hronološki" : "Hronološki – klik za najnovije prvo"}
                          className="rounded p-1 hover:bg-white hover:text-brand"
                        >
                          <ArrowDownUp className="h-3.5 w-3.5" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {prikaz.map((s) => {
                      const pocetno = s.vrsta_dokumenta === "PS" || s.vrsta_dokumenta === "DONOS";
                      const jeVP = s.magacin_vrsta === "veleprodaja";
                      const prodajna = jeVP ? s.vpc : s.mpc;
                      const red = pocetno
                        ? "bg-brand-bg font-medium"
                        : s.storno
                          ? "bg-danger/5"
                          : Number(s.ulaz) > 0
                            ? "bg-ok/5"
                            : "bg-white";
                      return (
                        <tr
                          key={`${s.vrsta_dokumenta}-${s.stavka_id ?? s.magacin_id}-${s.rb}`}
                          className={`border-t border-ink-line/60 ${red} ${
                            s.stornirana ? "text-ink-muted line-through decoration-danger/40" : "text-ink"
                          }`}
                        >
                          <td className="px-3 py-2 text-right text-ink-muted">{s.rb}</td>
                          <td className="whitespace-nowrap px-3 py-2">{datum(s.datum)}</td>
                          <td className="whitespace-nowrap px-3 py-2">
                            {s.dokument}
                            {s.stornirana === 1 && (
                              <span className="ml-2 rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger no-underline">
                                stornirana
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-ink-muted">{s.partner ?? "–"}</td>
                          {oba && (
                            <td className="whitespace-nowrap px-3 py-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                                  jeVP ? "bg-brand/10 text-brand" : "bg-brand-dark/10 text-brand-dark"
                                }`}
                              >
                                {jeVP ? "VP" : "MP"}
                              </span>
                            </td>
                          )}
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-ok">
                            {Number(s.ulaz) !== 0 ? kol(s.ulaz) : "–"}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-danger">
                            {Number(s.izlaz) !== 0 ? kol(s.izlaz) : "–"}
                          </td>
                          <td
                            className="px-3 py-2 text-right font-bold tabular-nums text-brand-dark"
                            title={oba ? `Stanje u magacinu ${s.magacin}: ${kol(s.saldo_magacina)}` : undefined}
                          >
                            {kol(s.saldo)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {s.nabavna_cijena !== null ? cijena(s.nabavna_cijena) : "–"}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {prodajna !== null && Number(prodajna) !== 0 ? cijena(prodajna) : "–"}
                          </td>
                          <td />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Finansijsko stanje (trenutne zalihe) */}
          <div className="flex w-full shrink-0 flex-col gap-3 xl:w-60">
            <NaslovKolone>Finansijsko stanje (danas)</NaslovKolone>
            <Plocica
              ikona={<CreditCard className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={cijena(finansije.prosjecnaNabavna)}
              naziv="Prosječna nabavna cijena"
            />
            <Plocica
              ikona={<Wallet className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={km(finansije.nabVrijednost)}
              naziv="Vrijednost po nabavnoj"
              prazno={finansije.nabVrijednost === 0}
            />
            {finansije.imaVP && (
              <>
                <Plocica
                  ikona={<CreditCard className="h-4 w-4 text-ok" />}
                  boja="bg-ok/10"
                  vrijednost={cijena(finansije.vpc)}
                  naziv="VPC (bez PDV-a)"
                />
                <Plocica
                  ikona={<Wallet className="h-4 w-4 text-ok" />}
                  boja="bg-ok/10"
                  vrijednost={km(finansije.vpVrijednost)}
                  naziv="Vrijednost VP magacina"
                  prazno={finansije.vpVrijednost === 0}
                />
              </>
            )}
            {finansije.imaMP && (
              <>
                <Plocica
                  ikona={<CreditCard className="h-4 w-4 text-ok" />}
                  boja="bg-ok/10"
                  vrijednost={cijena(finansije.mpc)}
                  naziv="MPC (sa PDV-om)"
                />
                <Plocica
                  ikona={<Wallet className="h-4 w-4 text-ok" />}
                  boja="bg-ok/10"
                  vrijednost={km(finansije.mpVrijednost)}
                  naziv="Vrijednost MP magacina"
                  prazno={finansije.mpVrijednost === 0}
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
