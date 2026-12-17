import { useEffect, useMemo, useState } from "react";
import {
  AlarmClock,
  ArrowDownUp,
  CalendarClock,
  CreditCard,
  FileText,
  Scale,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Truck,
  Undo2,
  Users,
  Wallet,
} from "lucide-react";
import { apiGet } from "../../utils/api";
import { danas, datum, km } from "../../utils/brojevi";
import { MaliSpiner, PorukaGreska, inputKlasa } from "../ui/Forma";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import { NaslovKolone, Plocica, RekapStavka, godineKartice } from "../ui/Kartica";
import { prikazPartnera } from "../kalkulacije/TrosakModal";
import type { Partner } from "../kalkulacije/obracun";

interface KarticaPartner {
  id: number;
  sifra: string;
  naziv: string;
  puni_naziv: string | null;
  tip: "kupac" | "dobavljac" | "kupac_dobavljac";
  jib: string | null;
  pdv_broj: string | null;
  adresa: string | null;
  postanski_broj: string | null;
  mjesto: string | null;
  rok_placanja_dana: number;
  kreditni_limit: string | null;
  aktivan: number;
}

// Saldo > 0 = partner duguje nama, < 0 = mi dugujemo partneru
interface Stanje {
  saldo: number;
  dospjelo: number;
  nedospjelo: number;
}

// Jedan red kartice – vidi proceduru kartice_partnera_pregled
interface KarticaStavka {
  rb: number;
  vrsta_dokumenta: "DONOS" | "PS" | "KALK" | "ZT" | "RAC" | "NAPL";
  dokument_id: number | null;
  stavka_id: number | null;
  datum: string;
  datum_valute: string | null;
  dokument: string;
  broj_veze: string | null;
  duguje: string;
  potrazuje: string;
  storno: number;
  stornirana: number;
  saldo: number;
}

interface Kartica {
  partner: KarticaPartner;
  stanje: Stanje;
  stavke: KarticaStavka[];
}

const TIP: Record<KarticaPartner["tip"], string> = {
  kupac: "Kupac",
  dobavljac: "Dobavljač",
  kupac_dobavljac: "Kupac i dobavljač",
};

// Svi partneri (i neaktivni – i oni imaju karticu)
const ucitajPartnere = (tekst: string) => {
  const p = new URLSearchParams({ aktivni: "0" });
  if (tekst) p.set("pretraga", tekst);
  return apiGet<{ partneri: Partner[] }>(`/api/partneri?${p}`).then((r) => r.partneri.slice(0, 50));
};

/** Saldo bez predznaka + opis strane */
const opisSalda = (v: number) =>
  v > 0 ? "partner duguje" : v < 0 ? "mi dugujemo" : "zatvoreno";

const bojaSalda = (v: number) => (v > 0 ? "text-ok" : v < 0 ? "text-danger" : "text-ink");

export function KarticePartneraPregled() {
  const [godina, setGodina] = useState(new Date().getFullYear());
  const [partner, setPartner] = useState<Partner | null>(null);
  const [traziUcitava, setTraziUcitava] = useState(false);

  const [kartica, setKartica] = useState<Kartica | null>(null);
  const [ucitavanje, setUcitavanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [najnovijePrvo, setNajnovijePrvo] = useState(true);

  useEffect(() => {
    if (!partner) {
      setKartica(null);
      return;
    }
    let otkazano = false;
    setUcitavanje(true);
    setGreska("");
    apiGet<Kartica>(`/api/kartice/partneri/${partner.id}?godina=${godina}`)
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
  }, [partner, godina]);

  const stavke = kartica?.stavke ?? [];
  const prikaz = useMemo(
    () => (najnovijePrvo ? [...stavke].reverse() : stavke),
    [stavke, najnovijePrvo],
  );

  // Promet izabrane godine
  const promet = useMemo(() => {
    let pocetno = 0;
    let duguje = 0;
    let potrazuje = 0;
    for (const s of stavke) {
      const d = Number(s.duguje);
      const p = Number(s.potrazuje);
      if (s.vrsta_dokumenta === "PS" || s.vrsta_dokumenta === "DONOS") pocetno += d - p;
      else {
        duguje += d;
        potrazuje += p;
      }
    }
    return { pocetno, duguje, potrazuje, saldo: stavke.length ? stavke[stavke.length - 1].saldo : 0 };
  }, [stavke]);

  const brojevi = useMemo(
    () => ({
      faktura: stavke.filter((s) => s.vrsta_dokumenta === "KALK" && s.storno === 0).length,
      troskova: stavke.filter((s) => s.vrsta_dokumenta === "ZT" && s.storno === 0).length,
      storno: stavke.filter((s) => s.storno === 1).length,
    }),
    [stavke],
  );

  const p = kartica?.partner;
  const stanje = kartica?.stanje;
  const limit = p?.kreditni_limit !== null && p?.kreditni_limit !== undefined ? Number(p.kreditni_limit) : null;
  const danasnji = danas();

  return (
    <div className="space-y-4">
      {/* Naslov; izabrani partner na sredini */}
      <div className="relative flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10">
          <Users className="h-5 w-5 text-brand" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-brand-dark">
            Kartica partnera
            <MaliSpiner aktivan={ucitavanje} />
          </h1>
          <p className="text-xs text-ink-muted">Duguje, potražuje i saldo partnera</p>
        </div>
        {p && (
          <div className="pointer-events-none absolute left-1/2 hidden max-w-[45%] -translate-x-1/2 text-center lg:block">
            <div className="truncate text-2xl font-bold text-ink">{p.naziv}</div>
            <div className="text-xs text-ink-muted">
              Šifra: {p.sifra} · {TIP[p.tip]}
              {p.jib ? ` · JIB ${p.jib}` : ""}
              {p.mjesto ? ` · ${p.mjesto}` : ""}
              {p.aktivan ? "" : " · neaktivan"}
            </div>
          </div>
        )}
      </div>

      {/* Filteri + rekapitulacija */}
      <div className="flex flex-col items-stretch gap-3 lg:flex-row">
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 rounded-2xl border border-ink-line/60 bg-white p-2.5 shadow-sm lg:w-[55%]">
          <div className="min-w-[240px] flex-1">
            <PretragaIzbor<Partner>
              izabrano={partner}
              oznaka={(x) => `${x.sifra} · ${x.naziv}`}
              ucitaj={ucitajPartnere}
              prikaz={prikazPartnera}
              onIzbor={setPartner}
              onUcitavanje={setTraziUcitava}
              placeholder="Pretraži partnera (šifra, naziv, JIB, mjesto)…"
            />
          </div>
          <MaliSpiner aktivan={traziUcitava} />
          <select
            className={`${inputKlasa} !w-24`}
            value={godina}
            onChange={(e) => setGodina(Number(e.target.value))}
            title="Godina"
          >
            {godineKartice().map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        {kartica && stavke.length > 0 && (
          <div className="flex flex-1 flex-wrap items-center gap-2 rounded-2xl border border-ink-line/60 bg-white p-2.5 shadow-sm">
            <RekapStavka
              ikona={<FileText className="h-4 w-4 text-brand" />}
              broj={brojevi.faktura}
              naziv="Ulaznih faktura"
              boja="bg-brand/10"
            />
            <RekapStavka
              ikona={<Truck className="h-4 w-4 text-brand" />}
              broj={brojevi.troskova}
              naziv="Računa troškova"
              boja="bg-brand/10"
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

      {!partner && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-ink-line/60 bg-white py-20 text-ink-line shadow-sm">
          <Users className="h-7 w-7" />
          <p className="text-sm text-ink-muted">Izaberite partnera da biste prikazali karticu.</p>
        </div>
      )}

      {kartica && p && stanje && (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          {/* Promet godine */}
          <div className="flex w-full shrink-0 flex-col gap-3 xl:w-60">
            <NaslovKolone>Promet {godina}</NaslovKolone>
            <Plocica
              ikona={<Scale className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={km(Math.abs(promet.pocetno))}
              naziv={`Početno stanje / donos · ${opisSalda(promet.pocetno)}`}
              bojaVrijednosti={bojaSalda(promet.pocetno)}
            />
            <Plocica
              ikona={<TrendingUp className="h-4 w-4 text-ok" />}
              boja="bg-ok/10"
              vrijednost={km(promet.duguje)}
              naziv="Duguje"
            />
            <Plocica
              ikona={<TrendingDown className="h-4 w-4 text-danger" />}
              boja="bg-danger/10"
              vrijednost={km(promet.potrazuje)}
              naziv="Potražuje"
            />
            <Plocica
              ikona={<Wallet className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={km(Math.abs(promet.saldo))}
              naziv={`Saldo ${godina} · ${opisSalda(promet.saldo)}`}
              bojaVrijednosti={bojaSalda(promet.saldo)}
              prazno={promet.saldo === 0}
            />
          </div>

          {/* Tabela */}
          <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-ink-line/60 bg-white shadow-sm">
            {stavke.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-20 text-ink-line">
                <CreditCard className="h-7 w-7" />
                <p className="text-sm text-ink-muted">Nema prometa za ovog partnera u {godina}. godini.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-3 py-2.5 text-right">Rb</th>
                      <th className="px-3 py-2.5">Datum</th>
                      <th className="px-3 py-2.5">Dokument</th>
                      <th className="px-3 py-2.5">Broj fakture</th>
                      <th className="px-3 py-2.5">Valuta</th>
                      <th className="px-3 py-2.5 text-right">Duguje</th>
                      <th className="px-3 py-2.5 text-right">Potražuje</th>
                      <th className="px-3 py-2.5 text-right">Saldo</th>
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
                      const red = pocetno
                        ? "bg-brand-bg font-medium"
                        : s.storno
                          ? "bg-danger/5"
                          : "bg-white";
                      const prosla = !!s.datum_valute && s.datum_valute.slice(0, 10) < danasnji && !s.storno && !s.stornirana;
                      return (
                        <tr
                          key={`${s.vrsta_dokumenta}-${s.stavka_id ?? 0}-${s.rb}`}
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
                          <td className="px-3 py-2 text-ink-muted">{s.broj_veze ?? "–"}</td>
                          <td
                            className={`whitespace-nowrap px-3 py-2 ${prosla ? "text-danger" : "text-ink-muted"}`}
                            title={prosla ? "Valuta je prošla" : undefined}
                          >
                            {s.datum_valute ? datum(s.datum_valute) : "–"}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-ok">
                            {Number(s.duguje) !== 0 ? km(s.duguje) : "–"}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-danger">
                            {Number(s.potrazuje) !== 0 ? km(s.potrazuje) : "–"}
                          </td>
                          <td className={`px-3 py-2 text-right font-bold tabular-nums ${s.saldo === 0 ? "text-brand-dark" : bojaSalda(s.saldo)}`}>
                            {km(s.saldo)}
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

          {/* Stanje danas (sve godine) */}
          <div className="flex w-full shrink-0 flex-col gap-3 xl:w-60">
            <NaslovKolone>Stanje (danas)</NaslovKolone>
            <Plocica
              ikona={<Wallet className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={km(Math.abs(stanje.saldo))}
              naziv={`Ukupni saldo · ${opisSalda(stanje.saldo)}`}
              bojaVrijednosti={bojaSalda(stanje.saldo)}
              prazno={stanje.saldo === 0}
            />
            <Plocica
              ikona={<AlarmClock className="h-4 w-4 text-danger" />}
              boja="bg-danger/10"
              vrijednost={km(Math.abs(stanje.dospjelo))}
              naziv="Dospjelo (valuta prošla)"
              bojaVrijednosti={stanje.dospjelo !== 0 ? "text-danger" : undefined}
            />
            <Plocica
              ikona={<CalendarClock className="h-4 w-4 text-ok" />}
              boja="bg-ok/10"
              vrijednost={km(Math.abs(stanje.nedospjelo))}
              naziv="Nije dospjelo"
            />
            <Plocica
              ikona={<CalendarClock className="h-4 w-4 text-brand" />}
              boja="bg-brand/10"
              vrijednost={`${p.rok_placanja_dana} dana`}
              naziv="Rok plaćanja"
            />
            {limit !== null && (
              <Plocica
                ikona={<ShieldCheck className="h-4 w-4 text-brand" />}
                boja="bg-brand/10"
                vrijednost={km(limit)}
                naziv={
                  stanje.saldo > limit
                    ? `Kreditni limit · prekoračen za ${km(stanje.saldo - limit)}`
                    : "Kreditni limit"
                }
                bojaVrijednosti={stanje.saldo > limit ? "text-danger" : undefined}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
