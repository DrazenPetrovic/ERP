import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { danas, datum, km, uBroj } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { inputKlasa, Odjeljak, Polje, PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import {
  danaNaServisu,
  NAZIV_ISHODA,
  nazivVrste,
  oznakaNaloga,
  uredjaj,
  type Ishod,
  type Servis,
} from "./servis";

const praznoZatvaranje = () => ({
  datum: danas(),
  ishod: "popravljen" as Ishod,
  izvrseniRadovi: "",
  ugradjeniDijelovi: "",
  cijenaUsluge: "",
  napomena: "",
});
type Zatvaranje = ReturnType<typeof praznoZatvaranje>;

// Jedan servisni nalog. zaZatvaranje: otvoren nalog ima formu za zatvaranje.
export function ServisiDetalji({
  id,
  zaZatvaranje,
  onZatvori,
  onPromjena,
}: {
  id: number;
  zaZatvaranje: boolean;
  onZatvori: () => void;
  onPromjena: () => void;
}) {
  const [s, setS] = useState<Servis | null>(null);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");
  const [z, setZ] = useState<Zatvaranje>(praznoZatvaranje);
  const [cuvanje, setCuvanje] = useState(false);

  const ucitaj = useCallback(() => {
    apiGet<{ servis: Servis }>(`/api/servisi/${id}`)
      .then((r) => {
        setS(r.servis);
        // Predloži procjenu sa prijema kao naplaćeni iznos
        setZ((f) =>
          f.cijenaUsluge || !r.servis.procjena_cijene
            ? f
            : { ...f, cijenaUsluge: String(Number(r.servis.procjena_cijene)).replace(".", ",") },
        );
      })
      .catch((e: Error) => setGreska(e.message));
  }, [id]);

  useEffect(ucitaj, [ucitaj]);

  const postavi = <K extends keyof Zatvaranje>(polje: K, v: Zatvaranje[K]) =>
    setZ((f) => ({ ...f, [polje]: v }));

  const zatvori = async (e: FormEvent) => {
    e.preventDefault();
    if (!s) return;
    setGreska("");
    const cijena = uBroj(z.cijenaUsluge);
    const g =
      (!z.datum && "Unesite datum zatvaranja.") ||
      (z.datum < s.datum_prijema.slice(0, 10) &&
        "Datum zatvaranja ne može biti prije datuma prijema.") ||
      (!z.izvrseniRadovi.trim() && "Upišite šta je urađeno.") ||
      ((Number.isNaN(cijena) || cijena < 0) && "Cijena mora biti pozitivan iznos.");
    if (g) {
      setGreska(g);
      return;
    }
    setCuvanje(true);
    try {
      await apiPost(`/api/servisi/${id}/zatvaranje`, z);
      setUspjeh(`Servisni nalog ${oznakaNaloga(s)} je zatvoren.`);
      onPromjena();
      ucitaj();
    } catch (err) {
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  const otvoren = s?.status === "otvoren";

  return (
    <Modal
      naslov={s ? `Servisni nalog ${oznakaNaloga(s)}` : "Servisni nalog"}
      onZatvori={onZatvori}
      sirina="max-w-4xl"
      ucitava={!s && !greska}
    >
      <PorukaUspjeh tekst={uspjeh} />
      {!(zaZatvaranje && otvoren) && <PorukaGreska tekst={greska} />}

      {s && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {otvoren ? (
              <span className="rounded bg-brand/10 px-2 py-0.5 text-brand">otvoren</span>
            ) : (
              <span
                className={`rounded px-2 py-0.5 ${
                  s.ishod === "nije_popravljen" ? "bg-danger/10 text-danger" : "bg-ok/10 text-ok"
                }`}
              >
                zatvoren{s.ishod ? ` – ${NAZIV_ISHODA[s.ishod].toLowerCase()}` : ""}
              </span>
            )}
            <span className="text-ink-muted">
              {otvoren
                ? `Na servisu ${danaNaServisu(s.datum_prijema)} dana`
                : `Trajanje ${danaNaServisu(s.datum_prijema, s.datum_zatvaranja)} dana`}
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <Blok naslov="Kupac">
              <Info naziv="Ime i prezime" v={s.kupac_ime} />
              <Info naziv="Telefon" v={s.kupac_telefon} />
              <Info naziv="Email" v={s.kupac_email} />
            </Blok>
            <Blok naslov="Uređaj">
              <Info naziv="Vrsta" v={nazivVrste(s.vrsta_uredjaja)} />
              <Info naziv="Marka / model" v={uredjaj(s)} />
              <Info naziv="IMEI / serijski" v={s.imei} mono />
              <Info naziv="Oprema" v={s.oprema} />
              <Info naziv="Stanje pri prijemu" v={s.stanje_uredjaja} />
            </Blok>
          </div>

          <Blok naslov="Prijem">
            <Info naziv="Datum prijema" v={datum(s.datum_prijema)} />
            <Info naziv="Opis kvara" v={s.opis_kvara} />
            <Info
              naziv="Procjena cijene"
              v={s.procjena_cijene !== null ? `${km(s.procjena_cijene)} KM` : null}
            />
            <Info naziv="Rok završetka" v={s.rok_zavrsetka ? datum(s.rok_zavrsetka) : null} />
            <Info naziv="Napomena" v={s.napomena} />
            <Info naziv="Primio" v={s.primio} />
          </Blok>

          {!otvoren && (
            <Blok naslov="Zatvaranje">
              <Info naziv="Datum zatvaranja" v={datum(s.datum_zatvaranja)} />
              <Info naziv="Ishod" v={s.ishod ? NAZIV_ISHODA[s.ishod] : null} />
              <Info naziv="Urađeno" v={s.izvrseni_radovi} />
              <Info naziv="Ugrađeni dijelovi" v={s.ugradjeni_dijelovi} />
              <Info
                naziv="Naplaćeno"
                v={s.cijena_usluge !== null ? `${km(s.cijena_usluge)} KM` : null}
              />
              <Info naziv="Napomena" v={s.napomena_zatvaranja} />
              <Info naziv="Zatvorio" v={s.zatvorio} />
            </Blok>
          )}

          {zaZatvaranje && otvoren && (
            <form
              onSubmit={zatvori}
              className="space-y-3 rounded-xl border-2 border-brand/30 bg-brand-bg/50 p-4"
            >
              <Odjeljak naslov="Zatvaranje naloga">
                <div className="grid gap-3 md:grid-cols-3">
                  <Polje label="Datum zatvaranja" obavezno>
                    <DatumPolje value={z.datum} onChange={(v) => postavi("datum", v)} />
                  </Polje>
                  <Polje label="Ishod" obavezno>
                    <select
                      className={inputKlasa}
                      value={z.ishod}
                      onChange={(e) => postavi("ishod", e.target.value as Ishod)}
                    >
                      <option value="popravljen">Popravljen</option>
                      <option value="nije_popravljen">Nije popravljen</option>
                    </select>
                  </Polje>
                  <Polje label="Naplaćeno (KM)">
                    <input
                      className={`${inputKlasa} text-right`}
                      inputMode="decimal"
                      value={z.cijenaUsluge}
                      onChange={(e) => postavi("cijenaUsluge", e.target.value)}
                    />
                  </Polje>
                </div>
                <div className="mt-3 space-y-3">
                  <Polje label="Šta je urađeno" obavezno>
                    <textarea
                      className={inputKlasa}
                      rows={3}
                      maxLength={2000}
                      value={z.izvrseniRadovi}
                      onChange={(e) => postavi("izvrseniRadovi", e.target.value)}
                      autoFocus
                    />
                  </Polje>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Polje label="Ugrađeni dijelovi">
                      <input
                        className={inputKlasa}
                        maxLength={1000}
                        value={z.ugradjeniDijelovi}
                        onChange={(e) => postavi("ugradjeniDijelovi", e.target.value)}
                      />
                    </Polje>
                    <Polje label="Napomena">
                      <input
                        className={inputKlasa}
                        maxLength={500}
                        value={z.napomena}
                        onChange={(e) => postavi("napomena", e.target.value)}
                      />
                    </Polje>
                  </div>
                </div>
              </Odjeljak>
              <PorukaGreska tekst={greska} />
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={onZatvori}
                  disabled={cuvanje}
                  className="rounded-lg border border-ink-line bg-white px-4 py-2 text-sm text-ink hover:bg-brand-bg"
                >
                  Odustani
                </button>
                <button
                  type="submit"
                  disabled={cuvanje}
                  className="flex items-center gap-2 rounded-lg bg-ok px-5 py-2 text-sm font-medium text-white hover:bg-ok/90 disabled:opacity-60"
                >
                  {cuvanje ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Zatvori nalog
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}

function Blok({ naslov, children }: { naslov: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-ink-line/60 p-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{naslov}</h3>
      <dl className="space-y-1 text-sm">{children}</dl>
    </section>
  );
}

function Info({ naziv, v, mono }: { naziv: string; v: string | null | undefined; mono?: boolean }) {
  if (!v) return null;
  return (
    <div className="grid grid-cols-[150px_1fr] gap-2">
      <dt className="text-ink-muted">{naziv}</dt>
      <dd className={`whitespace-pre-wrap text-ink ${mono ? "font-mono" : ""}`}>{v}</dd>
    </div>
  );
}
