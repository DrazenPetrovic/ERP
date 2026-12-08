import { useCallback, useEffect, useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { cijena, datum, km, kol } from "../../utils/brojevi";
import { PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";

interface Zaglavlje {
  id: number;
  vrsta_kalkulacije: "VP" | "MP";
  broj: number;
  godina: number;
  dobavljac_sifra: string;
  dobavljac: string;
  dobavljac_jib: string | null;
  magacin: string;
  broj_fakture: string;
  datum_fakture: string;
  datum_kalkulacije: string;
  datum_valute: string;
  ino_dobavljac: number;
  u_sistemu_pdv: number;
  iznos_bez_rabata: string;
  iznos_rabata: string;
  fakturna_vrijednost: string;
  iznos_pdv: string;
  za_placanje: string;
  zavisni_troskovi: string;
  nabavna_vrijednost: string;
  vp_vrijednost: string;
  mp_vrijednost: string;
  status: "zakljucena" | "stornirana";
  storno_za_id: number | null;
  storno_za: string | null;
  stornirana_sa: string | null;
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
  akcijski_rabat_procenat: string;
  fakturna_cijena: string;
  troskovi_po_jedinici: string;
  nabavna_cijena: string;
  pdv_stopa: string;
  vpc: string;
  mpc: string;
}

interface TrosakDetalji {
  id: number;
  trosak_id: number;
  partner: string;
  broj_racuna: string;
  datum_racuna: string;
  vrsta_troska: string;
  artikal: string | null;
  napomena: string | null;
  obracun_pdv: string;
  samo_pdv: number;
  iznos: string;
  iznos_pdv: string;
  za_placanje: string;
}

interface Detalji {
  kalkulacija: Zaglavlje;
  stavke: StavkaDetalji[];
  troskovi: TrosakDetalji[];
}

const TH = "px-2 py-2";
const TD = "px-2 py-1.5";

export function KalkulacijeDetalji({
  id,
  onZatvori,
  onStornirano,
}: {
  id: number;
  onZatvori: () => void;
  onStornirano: () => void;
}) {
  const [d, setD] = useState<Detalji | null>(null);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");
  const [potvrdaStorna, setPotvrdaStorna] = useState(false);
  const [storniranje, setStorniranje] = useState(false);

  const ucitaj = useCallback(() => {
    apiGet<Detalji>(`/api/kalkulacije/${id}`)
      .then(setD)
      .catch((e: Error) => setGreska(e.message));
  }, [id]);

  useEffect(ucitaj, [ucitaj]);

  const storniraj = async () => {
    setStorniranje(true);
    setGreska("");
    try {
      const r = await apiPost<{ storno: { vrsta_kalkulacije: string; broj: number; godina: number } }>(
        `/api/kalkulacije/${id}/storno`,
        {},
      );
      setUspjeh(
        `Kalkulacija je stornirana dokumentom ${r.storno.vrsta_kalkulacije} ${r.storno.broj}/${r.storno.godina}.`,
      );
      setPotvrdaStorna(false);
      onStornirano();
      ucitaj();
    } catch (err) {
      setPotvrdaStorna(false);
      setGreska((err as Error).message);
    } finally {
      setStorniranje(false);
    }
  };

  const k = d?.kalkulacija;
  const jeVP = k?.vrsta_kalkulacije === "VP";
  const moguStorno = k && k.status === "zakljucena" && k.storno_za_id === null;

  return (
    <Modal
      naslov={k ? `Kalkulacija ${k.vrsta_kalkulacije} ${k.broj}/${k.godina}` : "Kalkulacija"}
      onZatvori={onZatvori}
      sirina="max-w-6xl"
      ucitava={!d && !greska}
    >
      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      {k && d && (
        <div className="space-y-5">
          {(k.status === "stornirana" || k.storno_za) && (
            <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
              {k.storno_za
                ? `Ovo je storno dokument za kalkulaciju ${k.storno_za}.`
                : `Kalkulacija je stornirana dokumentom ${k.stornirana_sa ?? ""}.`}
            </div>
          )}

          <div className="grid gap-x-8 gap-y-1 text-sm md:grid-cols-3">
            <Info naziv="Dobavljač" vrijednost={`${k.dobavljac_sifra} – ${k.dobavljac}`} />
            <Info naziv="JIB" vrijednost={k.dobavljac_jib ?? "–"} />
            <Info naziv="Magacin" vrijednost={k.magacin} />
            <Info naziv="Faktura" vrijednost={k.broj_fakture} />
            <Info naziv="Datum fakture" vrijednost={datum(k.datum_fakture)} />
            <Info naziv="Valuta" vrijednost={datum(k.datum_valute)} />
            <Info naziv="Datum kalkulacije" vrijednost={datum(k.datum_kalkulacije)} />
            <Info
              naziv="PDV status"
              vrijednost={
                k.ino_dobavljac
                  ? "Ino dobavljač"
                  : k.u_sistemu_pdv
                    ? "U sistemu PDV-a"
                    : "Van sistema PDV-a"
              }
            />
            {k.napomena && <Info naziv="Napomena" vrijednost={k.napomena} />}
          </div>

          <div className="overflow-x-auto rounded-lg border border-ink-line/60">
            <table className="w-full text-sm">
              <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className={TH}>Rb</th>
                  <th className={TH}>Artikal</th>
                  <th className={TH}>JM</th>
                  <th className={`${TH} text-right`}>Količina</th>
                  <th className={`${TH} text-right`}>Cijena</th>
                  <th className={`${TH} text-right`}>Rab. %</th>
                  <th className={`${TH} text-right`}>Akc. %</th>
                  <th className={`${TH} text-right`}>Fakturna</th>
                  <th className={`${TH} text-right`}>Trošak/jed</th>
                  <th className={`${TH} text-right`}>Nabavna</th>
                  <th className={`${TH} text-right`}>PDV %</th>
                  <th className={`${TH} text-right`}>{jeVP ? "VPC" : "MPC"}</th>
                  <th className={`${TH} text-right`}>Nabavna vrij.</th>
                </tr>
              </thead>
              <tbody>
                {d.stavke.map((s) => (
                  <tr key={s.id} className="border-t border-ink-line/60">
                    <td className={`${TD} text-ink-muted`}>{s.rb}</td>
                    <td className={TD}>
                      <span className="font-mono text-ink-muted">{s.artikal_sifra}</span>{" "}
                      {s.artikal}
                    </td>
                    <td className={TD}>{s.jedinica_mjere}</td>
                    <td className={`${TD} text-right tabular-nums`}>{kol(s.kolicina)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.cijena)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.rabat_procenat)}</td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(s.akcijski_rabat_procenat)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.fakturna_cijena)}</td>
                    <td className={`${TD} text-right tabular-nums text-ink-muted`}>
                      {cijena(s.troskovi_po_jedinici)}
                    </td>
                    <td className={`${TD} text-right font-medium tabular-nums`}>
                      {cijena(s.nabavna_cijena)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.pdv_stopa)}</td>
                    <td className={`${TD} text-right font-medium tabular-nums`}>
                      {cijena(jeVP ? s.vpc : s.mpc)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(Number(s.kolicina) * Number(s.nabavna_cijena))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {d.troskovi.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Zavisni troškovi
              </h3>
              <div className="overflow-x-auto rounded-lg border border-ink-line/60">
                <table className="w-full text-sm">
                  <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className={TH}>Partner</th>
                      <th className={TH}>Račun</th>
                      <th className={TH}>Vrsta troška</th>
                      <th className={TH}>Na artikal</th>
                      <th className={TH}>PDV</th>
                      <th className={`${TH} text-right`}>Iznos</th>
                      <th className={`${TH} text-right`}>PDV</th>
                      <th className={`${TH} text-right`}>Za plaćanje</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.troskovi.map((t) => (
                      <tr key={t.id} className="border-t border-ink-line/60">
                        <td className={TD}>{t.partner}</td>
                        <td className={`${TD} whitespace-nowrap`}>
                          {t.broj_racuna}{" "}
                          <span className="text-ink-muted">({datum(t.datum_racuna)})</span>
                        </td>
                        <td className={TD}>
                          {t.vrsta_troska}
                          {t.napomena && <span className="text-ink-muted"> – {t.napomena}</span>}
                        </td>
                        <td className={TD}>{t.artikal ?? "svi"}</td>
                        <td className={TD}>
                          {t.samo_pdv ? "samo PDV" : t.obracun_pdv}
                        </td>
                        <td className={`${TD} text-right tabular-nums`}>{km(t.iznos)}</td>
                        <td className={`${TD} text-right tabular-nums`}>{km(t.iznos_pdv)}</td>
                        <td className={`${TD} text-right tabular-nums`}>{km(t.za_placanje)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-6">
            <dl className="grid min-w-[320px] gap-1 text-sm">
              <Iznos naziv="Fakturna vrijednost bez rabata" v={k.iznos_bez_rabata} />
              <Iznos naziv="Rabat" v={k.iznos_rabata} />
              <Iznos naziv="Fakturna vrijednost (osnovica)" v={k.fakturna_vrijednost} />
              <Iznos naziv="PDV dobavljača" v={k.iznos_pdv} />
              <Iznos naziv="Za plaćanje dobavljaču" v={k.za_placanje} jako />
              <Iznos naziv="Zavisni troškovi" v={k.zavisni_troskovi} />
              <Iznos naziv="Nabavna vrijednost" v={k.nabavna_vrijednost} jako />
              <Iznos
                naziv={jeVP ? "VP vrijednost" : "MP vrijednost sa PDV"}
                v={jeVP ? k.vp_vrijednost : k.mp_vrijednost}
                jako
              />
            </dl>
            {moguStorno && (
              <button
                type="button"
                onClick={() => setPotvrdaStorna(true)}
                className="flex items-center gap-2 rounded-lg border border-danger px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10"
              >
                <Undo2 className="h-4 w-4" /> Storniraj kalkulaciju
              </button>
            )}
          </div>
        </div>
      )}

      {potvrdaStorna && k && (
        <Modal
          naslov="Storno kalkulacije"
          onZatvori={() => !storniranje && setPotvrdaStorna(false)}
          sirina="max-w-md"
        >
          <p className="text-sm text-ink">
            Stornirati kalkulaciju{" "}
            <b>
              {k.vrsta_kalkulacije} {k.broj}/{k.godina}
            </b>
            ?
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Pravi se storno dokument sa današnjim datumom, roba se skida sa stanja, a nabavna
            cijena i {jeVP ? "VPC" : "MPC"} se vraćaju na vrijednosti od prije kalkulacije.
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
