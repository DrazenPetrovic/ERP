import { useCallback, useEffect, useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { cijena, datum, km, kol } from "../../utils/brojevi";
import { PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";

interface Zaglavlje {
  id: number;
  broj: number;
  godina: number;
  datum: string;
  iz_magacin: string;
  u_magacin: string;
  nabavna_vrijednost: string;
  vp_vrijednost: string;
  mp_vrijednost: string;
  status: "zakljucen" | "storniran";
  storno_za_id: number | null;
  storno_za: string | null;
  storniran_sa: string | null;
  napomena: string | null;
}

interface StavkaDetalji {
  id: number;
  rb: number;
  artikal_sifra: string;
  artikal: string;
  jedinica_mjere: string;
  kolicina: string;
  nabavna_cijena: string;
  vpc: string;
  mpc: string;
  pdv_stopa: string;
}

interface Detalji {
  transfer: Zaglavlje;
  stavke: StavkaDetalji[];
}

const TH = "px-2 py-2";
const TD = "px-2 py-1.5";

export function TransferiDetalji({
  id,
  onZatvori,
  onPromjena,
}: {
  id: number;
  onZatvori: () => void;
  onPromjena: () => void;
}) {
  const [d, setD] = useState<Detalji | null>(null);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");
  const [potvrdaStorna, setPotvrdaStorna] = useState(false);
  const [storniranje, setStorniranje] = useState(false);

  const ucitaj = useCallback(() => {
    apiGet<Detalji>(`/api/transferi/${id}`)
      .then(setD)
      .catch((e: Error) => setGreska(e.message));
  }, [id]);

  useEffect(ucitaj, [ucitaj]);

  const t = d?.transfer;
  const oznaka = t ? `${t.broj}/${t.godina}` : "";
  const moguStorno = t && t.status === "zakljucen" && t.storno_za_id === null;

  const storniraj = async () => {
    setStorniranje(true);
    setGreska("");
    try {
      const s = await apiPost<{ storno: { id: number; broj: number; godina: number } }>(
        `/api/transferi/${id}/storno`,
        {},
      );
      setUspjeh(`Transfer je storniran dokumentom ${s.storno.broj}/${s.storno.godina}.`);
      setPotvrdaStorna(false);
      onPromjena();
      ucitaj();
    } catch (err) {
      setPotvrdaStorna(false);
      setGreska((err as Error).message);
    } finally {
      setStorniranje(false);
    }
  };

  return (
    <Modal
      naslov={t ? `Transfer ${oznaka}` : "Transfer"}
      onZatvori={onZatvori}
      sirina="max-w-5xl"
      ucitava={!d && !greska}
    >
      <PorukaUspjeh tekst={uspjeh} />
      <PorukaGreska tekst={greska} />

      {t && d && (
        <div className="space-y-5">
          {(t.status === "storniran" || t.storno_za) && (
            <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
              {t.storno_za
                ? `Ovo je storno dokument za transfer ${t.storno_za}.`
                : `Transfer je storniran dokumentom ${t.storniran_sa ?? ""}.`}
            </div>
          )}

          <div className="grid gap-x-8 gap-y-1 text-sm md:grid-cols-3">
            <Info naziv="Iz magacina" vrijednost={t.iz_magacin} />
            <Info naziv="U magacin" vrijednost={t.u_magacin} />
            <Info naziv="Datum" vrijednost={datum(t.datum)} />
            {t.napomena && <Info naziv="Napomena" vrijednost={t.napomena} />}
          </div>

          <div className="overflow-x-auto rounded-lg border border-ink-line/60">
            <table className="w-full text-sm">
              <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className={TH}>Rb</th>
                  <th className={TH}>Artikal</th>
                  <th className={TH}>JM</th>
                  <th className={`${TH} text-right`}>Količina</th>
                  <th className={`${TH} text-right`}>Nabavna</th>
                  <th className={`${TH} text-right`}>VPC</th>
                  <th className={`${TH} text-right`}>MPC</th>
                  <th className={`${TH} text-right`}>PDV %</th>
                  <th className={`${TH} text-right`}>Nabavna vrij.</th>
                  <th className={`${TH} text-right`}>MP vrij.</th>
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
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.nabavna_cijena)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.vpc)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(s.mpc)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(s.pdv_stopa)}</td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(Number(s.kolicina) * Number(s.nabavna_cijena))}
                    </td>
                    <td className={`${TD} text-right font-medium tabular-nums`}>
                      {km(Number(s.kolicina) * Number(s.mpc))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-6">
            <dl className="grid min-w-[320px] gap-1 text-sm">
              <Iznos naziv="Nabavna vrijednost" v={t.nabavna_vrijednost} />
              <Iznos naziv="VP vrijednost" v={t.vp_vrijednost} />
              <Iznos naziv="MP vrijednost" v={t.mp_vrijednost} jako />
            </dl>
            {moguStorno && (
              <button
                type="button"
                onClick={() => setPotvrdaStorna(true)}
                className="flex items-center gap-2 rounded-lg border border-danger px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10"
              >
                <Undo2 className="h-4 w-4" /> Storniraj transfer
              </button>
            )}
          </div>
        </div>
      )}

      {potvrdaStorna && t && (
        <Modal
          naslov="Storno transfera"
          onZatvori={() => !storniranje && setPotvrdaStorna(false)}
          sirina="max-w-md"
        >
          <p className="text-sm text-ink">
            Stornirati transfer <b>{oznaka}</b>?
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Pravi se storno dokument sa današnjim datumom i roba se vraća iz MP u VP magacin. U MP
            magacinu mora još biti sva roba sa ovog transfera.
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
