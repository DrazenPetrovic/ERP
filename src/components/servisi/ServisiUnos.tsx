import { useState, type FormEvent } from "react";
import { Loader2, Save, X } from "lucide-react";
import { apiPost } from "../../utils/api";
import { danas, uBroj } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { inputKlasa, Odjeljak, Polje, PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { VRSTE_UREDJAJA } from "./servis";

// Prijem uređaja na servis – otvara novi servisni nalog
const praznaForma = () => ({
  datum: danas(),
  kupacIme: "",
  kupacTelefon: "",
  kupacEmail: "",
  vrstaUredjaja: "telefon",
  marka: "",
  model: "",
  imei: "",
  oprema: "",
  stanjeUredjaja: "",
  opisKvara: "",
  procjenaCijene: "",
  rokZavrsetka: "",
  napomena: "",
});
type Forma = ReturnType<typeof praznaForma>;

export function ServisiUnos() {
  const [forma, setForma] = useState<Forma>(praznaForma);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");

  const postavi = <K extends keyof Forma>(polje: K, vrijednost: Forma[K]) =>
    setForma((f) => ({ ...f, [polje]: vrijednost }));

  const ocisti = () => {
    setForma(praznaForma());
    setGreska("");
  };

  const sacuvaj = async (e: FormEvent) => {
    e.preventDefault();
    setGreska("");
    setUspjeh("");
    const procjena = uBroj(forma.procjenaCijene);
    const g =
      (!forma.datum && "Unesite datum prijema.") ||
      (!forma.kupacIme.trim() && "Ime kupca je obavezno.") ||
      (!forma.kupacTelefon.trim() && "Telefon kupca je obavezan.") ||
      (!forma.marka.trim() && "Marka uređaja je obavezna.") ||
      (!forma.opisKvara.trim() && "Opis kvara je obavezan.") ||
      ((Number.isNaN(procjena) || procjena < 0) && "Procjena cijene mora biti pozitivan iznos.") ||
      (forma.rokZavrsetka &&
        forma.rokZavrsetka < forma.datum &&
        "Rok završetka ne može biti prije datuma prijema.");
    if (g) {
      setGreska(g);
      return;
    }
    setCuvanje(true);
    try {
      const r = await apiPost<{ servis: { id: number; broj: number; godina: number } }>(
        "/api/servisi",
        forma,
      );
      setUspjeh(
        `Servisni nalog ${r.servis.broj}/${r.servis.godina} je otvoren (${forma.kupacIme.trim()}, ${forma.marka.trim()} ${forma.model.trim()}).`,
      );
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
    opts: { max?: number; obavezno?: boolean; desno?: boolean; decimalno?: boolean; mono?: boolean } = {},
  ) => (
    <Polje label={label} obavezno={opts.obavezno}>
      <input
        className={`${inputKlasa} ${opts.desno ? "text-right" : ""} ${opts.mono ? "font-mono" : ""}`}
        maxLength={opts.max}
        inputMode={opts.decimalno ? "decimal" : undefined}
        value={forma[polje]}
        onChange={(e) => postavi(polje, e.target.value)}
      />
    </Polje>
  );

  return (
    <div className="mx-auto my-auto w-3/4 rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold text-brand-dark">Prijem uređaja na servis</h1>
      <p className="text-sm text-ink-muted">Broj naloga se dodjeljuje automatski.</p>

      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      <form onSubmit={sacuvaj} className="mt-4 space-y-4">
        <Odjeljak naslov="Kupac">
          <div className="grid gap-3 md:grid-cols-4">
            <Polje label="Datum prijema" obavezno>
              <DatumPolje value={forma.datum} onChange={(v) => postavi("datum", v)} />
            </Polje>
            <Polje label="Ime i prezime" obavezno>
              <input
                className={inputKlasa}
                maxLength={150}
                value={forma.kupacIme}
                onChange={(e) => postavi("kupacIme", e.target.value)}
                autoFocus
              />
            </Polje>
            {tekstPolje("kupacTelefon", "Telefon", { max: 50, obavezno: true })}
            {tekstPolje("kupacEmail", "Email", { max: 150 })}
          </div>
        </Odjeljak>

        <Odjeljak naslov="Uređaj">
          <div className="grid gap-3 md:grid-cols-4">
            <Polje label="Vrsta uređaja" obavezno>
              <select
                className={inputKlasa}
                value={forma.vrstaUredjaja}
                onChange={(e) => postavi("vrstaUredjaja", e.target.value)}
              >
                {VRSTE_UREDJAJA.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </Polje>
            {tekstPolje("marka", "Marka", { max: 60, obavezno: true })}
            {tekstPolje("model", "Model", { max: 100 })}
            {tekstPolje("imei", "IMEI / serijski broj", { max: 30, mono: true })}
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {tekstPolje("oprema", "Ostavljena oprema (punjač, maska, SIM...)", { max: 300 })}
            {tekstPolje("stanjeUredjaja", "Stanje pri prijemu (oštećenja)", { max: 500 })}
          </div>
        </Odjeljak>

        <Odjeljak naslov="Kvar">
          <Polje label="Opis kvara" obavezno>
            <textarea
              className={inputKlasa}
              rows={3}
              maxLength={2000}
              value={forma.opisKvara}
              onChange={(e) => postavi("opisKvara", e.target.value)}
            />
          </Polje>
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            {tekstPolje("procjenaCijene", "Procjena cijene (KM)", { desno: true, decimalno: true })}
            <Polje label="Rok završetka">
              <DatumPolje value={forma.rokZavrsetka} onChange={(v) => postavi("rokZavrsetka", v)} />
            </Polje>
            <div className="md:col-span-2">{tekstPolje("napomena", "Napomena", { max: 500 })}</div>
          </div>
        </Odjeljak>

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
            Otvori nalog
          </button>
        </div>
      </form>
    </div>
  );
}
