import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, Printer, Send, Undo2 } from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { cijena, datum, km, kol } from "../../utils/brojevi";
import { PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { EsirFiskalizacija } from "./EsirFiskalizacija";
import { RacuniStampa } from "./RacuniStampa";
import { FiskalniZnak, type FiskalniStatus } from "./RacuniPregled";
import { nazivNacina } from "./obracunRacuna";

interface Zaglavlje {
  id: number;
  vrsta_racuna: "VP" | "MP";
  broj: number;
  godina: number;
  kupac_sifra: string | null;
  kupac: string | null;
  kupac_jib: string | null;
  kupac_adresa: string | null;
  kupac_mjesto: string | null;
  magacin: string;
  datum_racuna: string;
  datum_valute: string;
  nacin_placanja: string;
  iznos_bez_rabata: string;
  iznos_rabata: string;
  osnovica: string;
  iznos_pdv: string;
  za_placanje: string;
  nabavna_vrijednost: string;
  status: "zakljucen" | "storniran";
  storno_za_id: number | null;
  storno_za: string | null;
  storniran_sa: string | null;
  fiskalni_status: FiskalniStatus;
  fiskalni_broj: string | null;
  fiskalni_brojac: string | null;
  fiskalno_vrijeme: string | null;
  fiskalni_url: string | null;
  fiskalna_greska: string | null;
  napomena: string | null;
}

interface StavkaDetalji {
  id: number;
  rb: number;
  artikal_sifra: string;
  artikal: string;
  jedinica_mjere: string;
  kolicina: string;
  cijena: string;
  rabat_procenat: string;
  cijena_bez_pdv: string;
  cijena_sa_pdv: string;
  pdv_stopa: string;
  osnovica: string;
  iznos_pdv: string;
  iznos: string;
}

interface Detalji {
  racun: Zaglavlje;
  stavke: StavkaDetalji[];
}

const TH = "px-2 py-2";
const TD = "px-2 py-1.5";

export function RacuniDetalji({
  id,
  onZatvori,
  onPromjena,
  odmahStorno = false,
}: {
  id: number;
  onZatvori: () => void;
  onPromjena: () => void;
  /** Otvoren sa stranice "Storno računa": odmah ponudi potvrdu storna */
  odmahStorno?: boolean;
}) {
  const [d, setD] = useState<Detalji | null>(null);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");
  const [potvrdaStorna, setPotvrdaStorna] = useState(false);
  const [storniranje, setStorniranje] = useState(false);
  const [fiskalizacija, setFiskalizacija] = useState<{ id: number; oznaka: string } | null>(null);
  const [stampa, setStampa] = useState(false);
  const zatvoriStampu = useCallback(() => setStampa(false), []);

  const ucitaj = useCallback(() => {
    apiGet<Detalji>(`/api/racuni/${id}`)
      .then(setD)
      .catch((e: Error) => setGreska(e.message));
  }, [id]);

  useEffect(ucitaj, [ucitaj]);

  const r = d?.racun;
  const oznaka = r ? `${r.vrsta_racuna} ${r.broj}/${r.godina}` : "";
  const moguStorno = r && r.status === "zakljucen" && r.storno_za_id === null;
  const moguFiskalizovati = r && ["ceka", "greska"].includes(r.fiskalni_status);

  // Potvrda storna se nudi samo jednom, po prvom učitavanju računa
  const [ponudjenStorno, setPonudjenStorno] = useState(false);
  useEffect(() => {
    if (odmahStorno && !ponudjenStorno && r) {
      setPonudjenStorno(true);
      if (moguStorno) setPotvrdaStorna(true);
    }
  }, [odmahStorno, ponudjenStorno, r, moguStorno]);

  const storniraj = async () => {
    setStorniranje(true);
    setGreska("");
    try {
      const s = await apiPost<{
        storno: { id: number; vrsta_racuna: string; broj: number; godina: number; fiskalni_status: string };
      }>(`/api/racuni/${id}/storno`, {});
      const so = `${s.storno.vrsta_racuna} ${s.storno.broj}/${s.storno.godina}`;
      setUspjeh(`Račun je storniran dokumentom ${so}.`);
      setPotvrdaStorna(false);
      onPromjena();
      ucitaj();
      // Fiskalizovan original -> refundacija na ESIR-u
      if (s.storno.fiskalni_status === "ceka") {
        setFiskalizacija({ id: s.storno.id, oznaka: `Storno ${so}` });
      }
    } catch (err) {
      setPotvrdaStorna(false);
      setGreska((err as Error).message);
    } finally {
      setStorniranje(false);
    }
  };

  return (
    <Modal
      naslov={r ? `Račun ${oznaka}` : "Račun"}
      onZatvori={onZatvori}
      sirina="max-w-6xl"
      ucitava={!d && !greska}
    >
      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      {r && d && (
        <div className="space-y-5">
          {(r.status === "storniran" || r.storno_za) && (
            <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
              {r.storno_za
                ? `Ovo je storno dokument za račun ${r.storno_za}.`
                : `Račun je storniran dokumentom ${r.storniran_sa ?? ""}.`}
            </div>
          )}

          <div className="grid gap-x-8 gap-y-1 text-sm md:grid-cols-3">
            <Info
              naziv="Kupac"
              vrijednost={r.kupac ? `${r.kupac_sifra} – ${r.kupac}` : "Razni kupac"}
            />
            <Info naziv="JIB" vrijednost={r.kupac_jib ?? "–"} />
            <Info
              naziv="Adresa"
              vrijednost={[r.kupac_adresa, r.kupac_mjesto].filter(Boolean).join(", ") || "–"}
            />
            <Info naziv="Magacin" vrijednost={r.magacin} />
            <Info naziv="Datum računa" vrijednost={datum(r.datum_racuna)} />
            <Info naziv="Valuta" vrijednost={datum(r.datum_valute)} />
            <Info naziv="Način plaćanja" vrijednost={nazivNacina(r.nacin_placanja)} />
            {r.napomena && <Info naziv="Napomena" vrijednost={r.napomena} />}
          </div>

          {/* Fiskalizacija */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-ink-line/60 bg-brand-bg/50 px-4 py-3 text-sm">
            <span className="text-ink-muted">Fiskalni račun:</span>
            <FiskalniZnak
              status={r.fiskalni_status}
              broj={r.fiskalni_broj}
              greska={r.fiskalna_greska}
            />
            {r.fiskalni_brojac && <span className="text-ink-muted">brojač {r.fiskalni_brojac}</span>}
            {r.fiskalni_url && (
              <a
                href={r.fiskalni_url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-brand hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> provjera
              </a>
            )}
            {r.fiskalni_status === "greska" && r.fiskalna_greska && (
              <span className="text-danger">{r.fiskalna_greska}</span>
            )}
            {moguFiskalizovati && (
              <button
                type="button"
                onClick={() =>
                  setFiskalizacija({
                    id: r.id,
                    oznaka: `${r.storno_za_id ? "Storno" : "Račun"} ${oznaka}`,
                  })
                }
                className="ml-auto flex items-center gap-2 rounded-lg bg-brand px-3 py-1.5 font-medium text-white hover:bg-brand/90"
              >
                <Send className="h-4 w-4" /> Fiskalizuj
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-ink-line/60">
            <table className="w-full text-sm">
              <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className={TH}>Rb</th>
                  <th className={TH}>Artikal</th>
                  <th className={TH}>JM</th>
                  <th className={`${TH} text-right`}>Količina</th>
                  <th className={`${TH} text-right`}>{r.vrsta_racuna === "VP" ? "VPC" : "MPC"}</th>
                  <th className={`${TH} text-right`}>Rab. %</th>
                  <th className={`${TH} text-right`}>Cijena bez PDV</th>
                  <th className={`${TH} text-right`}>Cijena sa PDV</th>
                  <th className={`${TH} text-right`}>PDV %</th>
                  <th className={`${TH} text-right`}>Osnovica</th>
                  <th className={`${TH} text-right`}>PDV</th>
                  <th className={`${TH} text-right`}>Iznos</th>
                </tr>
              </thead>
              <tbody>
                {d.stavke.map((s) => (
                  <tr key={s.id} className="border-t border-ink-line/60">
                    <td className={`${TD} text-ink-muted`}>{s.rb}</td>
                    <td className={TD}>
                      <span className="font-mono text-ink-muted">{s.artikal_sifra}</span> {s.artikal}
                    </td>
                    <td className={TD}>{s.jedinica_mjere}</td>
                    <td className={`${TD} text-right tabular-nums`}>{kol(s.kolicina)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.cijena)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.rabat_procenat)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.cijena_bez_pdv)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.cijena_sa_pdv)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.pdv_stopa)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.osnovica)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.iznos_pdv)}</td>
                    <td className={`${TD} text-right font-medium tabular-nums`}>{km(s.iznos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-6">
            <dl className="grid min-w-[320px] gap-1 text-sm">
              <Iznos naziv="Vrijednost sa PDV prije rabata" v={r.iznos_bez_rabata} />
              <Iznos naziv="Rabat" v={r.iznos_rabata} />
              <Iznos naziv="Osnovica" v={r.osnovica} />
              <Iznos naziv="PDV" v={r.iznos_pdv} />
              <Iznos naziv="Za plaćanje" v={r.za_placanje} jako />
              <Iznos naziv="Nabavna vrijednost" v={r.nabavna_vrijednost} />
              <Iznos
                naziv="Razlika u cijeni (RUC)"
                v={String(Number(r.osnovica) - Number(r.nabavna_vrijednost))}
              />
            </dl>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setStampa(true)}
                disabled={stampa}
                className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
              >
                {stampa ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4" />
                )}
                Štampaj (A4)
              </button>
              {moguStorno && (
                <button
                  type="button"
                  onClick={() => setPotvrdaStorna(true)}
                  className="flex items-center gap-2 rounded-lg border border-danger px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10"
                >
                  <Undo2 className="h-4 w-4" /> Storniraj račun
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {potvrdaStorna && r && (
        <Modal
          naslov="Storno računa"
          onZatvori={() => !storniranje && setPotvrdaStorna(false)}
          sirina="max-w-md"
        >
          <p className="text-sm text-ink">
            Stornirati račun <b>{oznaka}</b>?
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Pravi se storno dokument sa današnjim datumom i roba se vraća na stanje.
            {r.fiskalni_status === "fiskalizovan"
              ? " Na ESIR se zatim šalje refundacija sa referencom na fiskalni račun."
              : " Račun nije fiskalizovan, pa se ni storno ne šalje na ESIR."}
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setPotvrdaStorna(false)}
              disabled={storniranje}
              className="rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
            >
              Odustani
            </button>
            <button
              type="button"
              onClick={storniraj}
              disabled={storniranje}
              className="flex items-center gap-2 rounded-lg bg-danger px-5 py-2 text-sm font-medium text-white hover:bg-danger/90 disabled:opacity-60"
            >
              {storniranje && <Loader2 className="h-4 w-4 animate-spin" />}
              Storniraj
            </button>
          </div>
        </Modal>
      )}

      {stampa && <RacuniStampa id={id} onZatvori={zatvoriStampu} onGreska={setGreska} />}

      {fiskalizacija && (
        <EsirFiskalizacija
          racunId={fiskalizacija.id}
          oznaka={fiskalizacija.oznaka}
          onZatvori={() => {
            setFiskalizacija(null);
            onPromjena();
            ucitaj();
          }}
        />
      )}
    </Modal>
  );
}

function Info({ naziv, vrijednost }: { naziv: string; vrijednost: string }) {
  return (
    <div className="flex gap-2">
      <span className="text-ink-muted">{naziv}:</span>
      <span className="text-ink">{vrijednost}</span>
    </div>
  );
}

function Iznos({ naziv, v, jako }: { naziv: string; v: string; jako?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${jako ? "font-semibold" : ""}`}>
      <dt className={jako ? "text-ink" : "text-ink-muted"}>{naziv}</dt>
      <dd className="tabular-nums text-ink">{km(v)}</dd>
    </div>
  );
}
