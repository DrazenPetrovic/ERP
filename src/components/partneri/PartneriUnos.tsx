import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Plus, Save, X } from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { inputKlasa, Odjeljak, Polje, PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import { NAZIV_ENTITETA, NovoMjestoModal, type Drzava, type Mjesto } from "./NovoMjestoModal";

// Šifra se dodjeljuje automatski. Mjesto se bira iz šifarnika (poštanski
// broj, entitet i država dolaze iz izabranog mjesta).
const PRAZNA_FORMA = {
  naziv: "",
  tip: "kupac",
  vrstaLica: "pravno",
  jib: "",
  pdvBroj: "",
  pdvObveznik: false, // prati PDV broj (12 cifara = u sistemu PDV-a)
  adresa: "",
  telefon: "",
  email: "",
  kontaktOsoba: "",
  ziroRacun: "",
  banka: "",
  rokPlacanjaDana: "",
  rabatProcenat: "",
  kreditniLimit: "",
  napomena: "",
};
type Forma = typeof PRAZNA_FORMA;

const TIPOVI = [
  { value: "kupac", label: "Kupac" },
  { value: "dobavljac", label: "Dobavljač" },
  { value: "kupac_dobavljac", label: "Kupac i dobavljač" },
];
const filtrirajMjesta = (lista: Mjesto[], drzava: string, tekst: string) => {
  const t = tekst.toLowerCase();
  return lista
    .filter(
      (m) =>
        m.drzava === drzava &&
        (!t || m.naziv.toLowerCase().includes(t) || m.postanski_broj.startsWith(t)),
    )
    .slice(0, 50);
};

// Polje pozeleni kad je unesen tačan broj cifara
const kompletno = (v: string, duzina: number) =>
  v.length === duzina ? "!border-ok bg-ok/10 focus:!ring-ok/20" : "";

export function PartneriUnos() {
  const [forma, setForma] = useState<Forma>(PRAZNA_FORMA);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");

  // Šifarnici država i mjesta
  const [drzave, setDrzave] = useState<Drzava[]>([]);
  const [mjesta, setMjesta] = useState<Mjesto[] | null>(null);
  const [drzava, setDrzava] = useState("BA");
  const [mjesto, setMjesto] = useState<Mjesto | null>(null);
  const [novoMjesto, setNovoMjesto] = useState(false);

  useEffect(() => {
    apiGet<{ drzave: Drzava[]; mjesta: Mjesto[] }>("/api/mjesta")
      .then((r) => {
        setDrzave(r.drzave);
        setMjesta(r.mjesta);
      })
      .catch((e: Error) => setGreska(e.message));
  }, []);

  const promjenaDrzave = (d: string) => {
    setDrzava(d);
    if (mjesto && mjesto.drzava !== d) setMjesto(null);
  };

  const dodatoMjesto = (m: Mjesto) => {
    setMjesta((prev) => [...(prev ?? []), m].sort((a, b) => a.naziv.localeCompare(b.naziv)));
    setDrzava(m.drzava);
    setMjesto(m);
    setNovoMjesto(false);
  };

  const postavi = <K extends keyof Forma>(polje: K, vrijednost: Forma[K]) =>
    setForma((f) => ({ ...f, [polje]: vrijednost }));

  // Samo cifre za JIB i PDV broj; kucanje nije ograničeno – polje je zeleno
  // samo kad je broj cifara tačan, a pogrešna dužina se odbija pri čuvanju
  const postaviCifre = (polje: "jib" | "pdvBroj", v: string) => {
    const cifre = v.replace(/\D/g, "").slice(0, 30);
    setForma((f) =>
      polje === "pdvBroj"
        ? // PIB je osnova ulaska u sistem PDV-a: 12 cifara = u sistemu, inače nije
          { ...f, pdvBroj: cifre, pdvObveznik: cifre.length === 12 }
        : { ...f, jib: cifre },
    );
  };

  const promjenaVrsteLica = (v: string) => setForma((f) => ({ ...f, vrstaLica: v }));

  const ocisti = () => {
    setForma((f) => ({ ...PRAZNA_FORMA, tip: f.tip }));
    setMjesto(null);
    setGreska("");
  };

  const sacuvaj = async (e: FormEvent) => {
    e.preventDefault();
    setGreska("");
    setUspjeh("");
    if (!forma.naziv.trim()) {
      setGreska("Naziv partnera je obavezan.");
      return;
    }
    if (forma.jib && forma.jib.length !== 13) {
      setGreska("JIB mora imati tačno 13 cifara.");
      return;
    }
    if (forma.pdvBroj && forma.pdvBroj.length !== 12) {
      setGreska("PDV broj mora imati tačno 12 cifara.");
      return;
    }
    if (!mjesto) {
      setGreska("Izaberite mjesto partnera.");
      return;
    }
    setCuvanje(true);
    try {
      const r = await apiPost<{ partner: { id: number; sifra: string } }>("/api/partneri", {
        ...forma,
        mjestoId: mjesto.id,
      });
      setUspjeh(`Partner "${forma.naziv.trim()}" je sačuvan pod šifrom ${r.partner.sifra}.`);
      ocisti();
    } catch (err) {
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  const tekstPolje = (
    polje: keyof Forma,
    label: string,
    opts: { max?: number; obavezno?: boolean; desno?: boolean; decimalno?: boolean } = {},
  ) => (
    <Polje label={label} obavezno={opts.obavezno}>
      <input
        className={`${inputKlasa} ${opts.desno ? "text-right" : ""}`}
        maxLength={opts.max}
        inputMode={opts.decimalno ? "decimal" : undefined}
        value={forma[polje] as string}
        onChange={(e) => postavi(polje, e.target.value)}
      />
    </Polje>
  );

  return (
    <div className="mx-auto my-auto w-3/4 rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold text-brand-dark">Unos partnera</h1>
      <p className="text-sm text-ink-muted">Šifra se dodjeljuje automatski.</p>

      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      <form onSubmit={sacuvaj} className="mt-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2">
            <Polje label="Naziv partnera" obavezno>
              <input
                className={inputKlasa}
                maxLength={200}
                value={forma.naziv}
                onChange={(e) => postavi("naziv", e.target.value)}
                autoFocus
              />
            </Polje>
          </div>
            <Polje label="Tip" obavezno>
              <select
                className={inputKlasa}
                value={forma.tip}
                onChange={(e) => postavi("tip", e.target.value)}
              >
                {TIPOVI.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Polje>
            <Polje label="Vrsta lica" obavezno>
              <select
                className={inputKlasa}
                value={forma.vrstaLica}
                onChange={(e) => promjenaVrsteLica(e.target.value)}
              >
                <option value="pravno">Pravno lice</option>
                <option value="fizicko">Fizičko lice</option>
              </select>
            </Polje>
        </div>

        <Odjeljak naslov="Porezni podaci">
          <div className="grid items-end gap-3 md:grid-cols-3">
            <Polje label="JIB (13 cifara)">
              <input
                className={`${inputKlasa} font-mono ${kompletno(forma.jib, 13)}`}
                inputMode="numeric"
                value={forma.jib}
                onChange={(e) => postaviCifre("jib", e.target.value)}
              />
            </Polje>
            <Polje label="PDV broj (12 cifara)">
              <input
                className={`${inputKlasa} font-mono ${kompletno(forma.pdvBroj, 12)}`}
                inputMode="numeric"
                value={forma.pdvBroj}
                onChange={(e) => postaviCifre("pdvBroj", e.target.value)}
              />
            </Polje>
            <label
              className="flex items-center gap-2 pb-2 text-sm text-ink"
              title="Određuje se automatski po PDV broju (12 cifara = u sistemu PDV-a)"
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={forma.pdvObveznik}
                disabled
                readOnly
              />
              U sistemu PDV-a
              <span className="text-xs text-ink-muted">(po PDV broju)</span>
            </label>
          </div>
        </Odjeljak>

        <Odjeljak naslov="Adresa">
          <div className="grid gap-3 md:grid-cols-6">
            <div className="md:col-span-3">{tekstPolje("adresa", "Ulica i broj", { max: 200 })}</div>
            <div className="md:col-span-3">
              <Polje label="Država" obavezno ucitava={mjesta === null && !greska}>
                <select
                  className={inputKlasa}
                  value={drzava}
                  onChange={(e) => promjenaDrzave(e.target.value)}
                >
                  {drzave.length === 0 && <option value="BA">Bosna i Hercegovina</option>}
                  {drzave.map((d) => (
                    <option key={d.oznaka} value={d.oznaka}>
                      {d.naziv}
                    </option>
                  ))}
                </select>
              </Polje>
            </div>
            <div className="md:col-span-3">
              <Polje label="Mjesto" obavezno ucitava={mjesta === null && !greska}>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <PretragaIzbor<Mjesto>
                      izabrano={mjesto}
                      oznaka={(m) => `${m.postanski_broj ? `${m.postanski_broj} ` : ""}${m.naziv}`}
                      ucitaj={async (t) => filtrirajMjesta(mjesta ?? [], drzava, t)}
                      lokalno={(t) => (mjesta ? filtrirajMjesta(mjesta, drzava, t) : null)}
                      prikaz={(m) => (
                        <div className="flex justify-between gap-3">
                          <span>{m.naziv}</span>
                          <span className="font-mono text-ink-muted">{m.postanski_broj}</span>
                        </div>
                      )}
                      onIzbor={setMjesto}
                      placeholder="Pretraga po nazivu ili poštanskom broju"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setNovoMjesto(true)}
                    disabled={mjesta === null}
                    title="Mjesta nema u listi – dodaj novo"
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-ink-line px-3 text-sm text-ink hover:bg-brand-bg disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" /> Novo
                  </button>
                </div>
              </Polje>
            </div>
            <div className="md:col-span-1">
              <Polje label="Poštanski broj">
                <input
                  className={`${inputKlasa} bg-brand-bg`}
                  readOnly
                  tabIndex={-1}
                  value={mjesto?.postanski_broj ?? ""}
                />
              </Polje>
            </div>
            <div className="md:col-span-2">
              <Polje label="Entitet">
                <input
                  className={`${inputKlasa} bg-brand-bg`}
                  readOnly
                  tabIndex={-1}
                  value={
                    mjesto
                      ? mjesto.entitet
                        ? NAZIV_ENTITETA[mjesto.entitet]
                        : "Inostranstvo"
                      : ""
                  }
                />
              </Polje>
            </div>
          </div>
        </Odjeljak>

        <Odjeljak naslov="Kontakt">
          <div className="grid gap-3 md:grid-cols-3">
            {tekstPolje("telefon", "Telefon", { max: 50 })}
            {tekstPolje("email", "Email", { max: 150 })}
            {tekstPolje("kontaktOsoba", "Kontakt osoba", { max: 150 })}
          </div>
        </Odjeljak>

        <Odjeljak naslov="Plaćanje">
          <div className="grid gap-3 md:grid-cols-5">
            {tekstPolje("ziroRacun", "Žiro račun", { max: 30 })}
            {tekstPolje("banka", "Banka", { max: 100 })}
            {tekstPolje("rokPlacanjaDana", "Rok plaćanja (dana)", { desno: true, max: 3 })}
            {tekstPolje("rabatProcenat", "Rabat %", { desno: true, decimalno: true })}
            {tekstPolje("kreditniLimit", "Kreditni limit (KM)", { desno: true, decimalno: true })}
          </div>
        </Odjeljak>

        <Polje label="Napomena">
          <textarea
            className={inputKlasa}
            rows={2}
            maxLength={2000}
            value={forma.napomena}
            onChange={(e) => postavi("napomena", e.target.value)}
          />
        </Polje>

        <div className="flex justify-end gap-3 border-t border-ink-line/60 pt-4">
          <button
            type="button"
            onClick={ocisti}
            className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
          >
            <X className="h-4 w-4" /> Očisti
          </button>
          <button
            type="submit"
            disabled={cuvanje}
            className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
          >
            {cuvanje ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Sačuvaj
          </button>
        </div>
      </form>

      {novoMjesto && (
        <NovoMjestoModal
          drzave={drzave}
          drzava={drzava}
          onSacuvano={dodatoMjesto}
          onZatvori={() => setNovoMjesto(false)}
        />
      )}
    </div>
  );
}
