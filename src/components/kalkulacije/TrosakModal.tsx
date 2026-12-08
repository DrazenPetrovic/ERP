import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiGet } from "../../utils/api";
import { km, round, uBroj } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { inputKlasa, Polje, PorukaGreska } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import {
  zbirRacuna,
  type ObracunPdv,
  type Partner,
  type RacunTroska,
  type Stavka,
  type StavkaTroska,
  type VrstaTroska,
} from "./obracun";

let sljedeciKljuc = 1;

const novaStavka = (): StavkaTroska => ({
  kljuc: sljedeciKljuc++,
  vrstaTroskaId: "",
  artikalId: null,
  napomena: "",
  obracunPdv: "domaci",
  samoPdv: false,
  iznos: "",
  iznosPdv: "",
  pdvRucno: false,
});

const OBRACUNI: { value: ObracunPdv; label: string }[] = [
  { value: "domaci", label: "Domaći PDV" },
  { value: "ino", label: "Ino (PDV se ne plaća partneru)" },
  { value: "bez", label: "Bez PDV-a" },
];

// Tip dokumenta za elektronsku KUF (isti šifarnik kao u KANCELARIJA_WEB)
const TIPOVI_KUF = [
  { value: "01", label: "01 – Ulazne fakture iz zemlje" },
  { value: "02", label: "02 – Za vlastitu potrošnju" },
  { value: "03", label: "03 – Avansna faktura" },
  { value: "04", label: "04 – JCI (uvoz)" },
  { value: "05", label: "05 – Ostalo (usluge iz inostranstva...)" },
];

export const ucitajPartnere = (tekst: string, tip?: string) => {
  const p = new URLSearchParams({ aktivni: "1" });
  if (tekst) p.set("pretraga", tekst);
  if (tip) p.set("tip", tip);
  return apiGet<{ partneri: Partner[] }>(`/api/partneri?${p}`).then((r) => r.partneri.slice(0, 30));
};

export const prikazPartnera = (p: Partner) => (
  <div className="flex justify-between gap-3">
    <span>
      <span className="font-mono text-ink-muted">{p.sifra}</span> {p.naziv}
    </span>
    <span className="text-ink-muted">{p.mjesto ?? ""}</span>
  </div>
);

/**
 * Unos/izmjena jednog računa zavisnog troška (jedan partner, jedan račun,
 * više stavki). Vraća gotov račun preko onSacuvaj.
 */
export function TrosakModal({
  racun,
  stavkeKalkulacije,
  vrsteTroskova,
  standardnaStopa,
  datumPredlog,
  onSacuvaj,
  onZatvori,
}: {
  racun: RacunTroska | null;
  stavkeKalkulacije: Stavka[];
  vrsteTroskova: VrstaTroska[];
  standardnaStopa: number;
  datumPredlog: string;
  onSacuvaj: (r: RacunTroska) => void;
  onZatvori: () => void;
}) {
  const [partner, setPartner] = useState<Partner | null>(racun?.partner ?? null);
  const [brojRacuna, setBrojRacuna] = useState(racun?.brojRacuna ?? "");
  const [datumRacuna, setDatumRacuna] = useState(racun?.datumRacuna ?? datumPredlog);
  const [tipKuf, setTipKuf] = useState(racun?.tipDokumentaKuf ?? "01");
  const [stavke, setStavke] = useState<StavkaTroska[]>(racun?.stavke ?? [novaStavka()]);
  const [greska, setGreska] = useState("");
  const [partnerPretraga, setPartnerPretraga] = useState(false);

  const autoPdv = (s: StavkaTroska): string => {
    if (s.pdvRucno || s.samoPdv) return s.iznosPdv;
    if (s.obracunPdv !== "domaci") return "";
    const iznos = uBroj(s.iznos);
    return Number.isFinite(iznos) && iznos > 0
      ? round((iznos * standardnaStopa) / 100, 2).toFixed(2)
      : "";
  };

  const izmijeni = (kljuc: number, promjena: Partial<StavkaTroska>) =>
    setStavke((prev) =>
      prev.map((s) => {
        if (s.kljuc !== kljuc) return s;
        const nova = { ...s, ...promjena };
        if (nova.samoPdv) nova.iznos = "";
        if (nova.obracunPdv === "bez") {
          nova.iznosPdv = "";
          nova.pdvRucno = false;
          nova.samoPdv = false;
        }
        return { ...nova, iznosPdv: autoPdv(nova) };
      }),
    );

  const ukupno = zbirRacuna({
    kljuc: 0,
    partner: partner!,
    brojRacuna,
    datumRacuna,
    tipDokumentaKuf: tipKuf,
    stavke,
  });

  const sacuvaj = () => {
    setGreska("");
    if (!partner) return setGreska("Izaberite partnera (prevoznik, špediter...).");
    if (!brojRacuna.trim()) return setGreska("Unesite broj računa.");
    if (!datumRacuna) return setGreska("Unesite datum računa.");
    if (stavke.length === 0) return setGreska("Račun nema stavki.");
    for (const [i, s] of stavke.entries()) {
      const p = `Stavka ${i + 1}: `;
      const iznos = uBroj(s.iznos);
      const pdv = uBroj(s.iznosPdv);
      if (!s.vrstaTroskaId) return setGreska(`${p}izaberite vrstu troška.`);
      if (!Number.isFinite(iznos) || iznos < 0) return setGreska(`${p}neispravan iznos.`);
      if (!Number.isFinite(pdv) || pdv < 0) return setGreska(`${p}neispravan PDV.`);
      if (s.samoPdv && pdv <= 0) return setGreska(`${p}kod "samo PDV" unesite iznos PDV-a.`);
      if (!s.samoPdv && iznos <= 0) return setGreska(`${p}unesite iznos troška.`);
    }
    onSacuvaj({
      kljuc: racun?.kljuc ?? sljedeciKljuc++,
      partner,
      brojRacuna: brojRacuna.trim(),
      datumRacuna,
      tipDokumentaKuf: tipKuf,
      stavke,
    });
  };

  return (
    <Modal
      naslov={racun ? "Izmjena računa zavisnog troška" : "Novi račun zavisnog troška"}
      onZatvori={onZatvori}
      sirina="max-w-5xl"
    >
      <div className="grid gap-3 md:grid-cols-6">
        <div className="md:col-span-3">
          <Polje label="Partner (izdavalac računa)" obavezno ucitava={partnerPretraga}>
            <PretragaIzbor<Partner>
              onUcitavanje={setPartnerPretraga}
              izabrano={partner}
              oznaka={(p) => `${p.sifra} – ${p.naziv}`}
              ucitaj={(t) => ucitajPartnere(t)}
              prikaz={prikazPartnera}
              onIzbor={setPartner}
              placeholder="Pretraga partnera"
              autoFocus={!partner}
            />
          </Polje>
        </div>
        <Polje label="Broj računa" obavezno>
          <input
            className={inputKlasa}
            maxLength={50}
            value={brojRacuna}
            onChange={(e) => setBrojRacuna(e.target.value)}
          />
        </Polje>
        <Polje label="Datum računa" obavezno>
          <DatumPolje value={datumRacuna} onChange={setDatumRacuna} />
        </Polje>
        <Polje label="Tip dokumenta (KUF)">
          <select className={inputKlasa} value={tipKuf} onChange={(e) => setTipKuf(e.target.value)}>
            {TIPOVI_KUF.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Polje>
      </div>

      <div className="mt-5 overflow-x-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-2 py-2">Vrsta troška</th>
              <th className="px-2 py-2">Na artikal</th>
              <th className="px-2 py-2">Obračun PDV</th>
              <th className="px-2 py-2 text-center">Samo PDV</th>
              <th className="px-2 py-2 text-right">Iznos bez PDV</th>
              <th className="px-2 py-2 text-right">PDV</th>
              <th className="px-2 py-2">Napomena</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {stavke.map((s) => (
              <tr key={s.kljuc} className="border-t border-ink-line/60 align-top">
                <td className="px-2 py-2">
                  <select
                    className={inputKlasa}
                    value={s.vrstaTroskaId}
                    onChange={(e) => izmijeni(s.kljuc, { vrstaTroskaId: e.target.value })}
                  >
                    <option value="">– izaberite –</option>
                    {vrsteTroskova.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.naziv}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-2">
                  <select
                    className={inputKlasa}
                    value={s.artikalId ?? ""}
                    onChange={(e) =>
                      izmijeni(s.kljuc, {
                        artikalId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Svi artikli (srazmjerno)</option>
                    {stavkeKalkulacije.map((sk) => (
                      <option key={sk.artikal.id} value={sk.artikal.id}>
                        {sk.artikal.naziv}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-2">
                  <select
                    className={inputKlasa}
                    value={s.obracunPdv}
                    onChange={(e) =>
                      izmijeni(s.kljuc, {
                        obracunPdv: e.target.value as ObracunPdv,
                        pdvRucno: false,
                      })
                    }
                  >
                    {OBRACUNI.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    className="mt-2.5 h-4 w-4 accent-brand"
                    title="UIO – plaća se samo PDV, iznos je 0"
                    disabled={s.obracunPdv !== "domaci"}
                    checked={s.samoPdv}
                    onChange={(e) => izmijeni(s.kljuc, { samoPdv: e.target.checked })}
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    className={`${inputKlasa} w-28 text-right`}
                    inputMode="decimal"
                    disabled={s.samoPdv}
                    value={s.iznos}
                    onChange={(e) => izmijeni(s.kljuc, { iznos: e.target.value })}
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    className={`${inputKlasa} w-24 text-right`}
                    inputMode="decimal"
                    disabled={s.obracunPdv === "bez"}
                    value={s.iznosPdv}
                    onChange={(e) =>
                      izmijeni(s.kljuc, { iznosPdv: e.target.value, pdvRucno: true })
                    }
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    className={inputKlasa}
                    maxLength={255}
                    value={s.napomena}
                    onChange={(e) => izmijeni(s.kljuc, { napomena: e.target.value })}
                  />
                </td>
                <td className="px-2 py-2">
                  <button
                    type="button"
                    onClick={() => setStavke((prev) => prev.filter((x) => x.kljuc !== s.kljuc))}
                    className="mt-1 rounded p-1.5 text-ink-muted hover:bg-danger/10 hover:text-danger"
                    title="Ukloni stavku"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setStavke((prev) => [...prev, novaStavka()])}
          className="flex items-center gap-2 rounded-lg border border-ink-line px-3 py-2 text-sm text-ink hover:bg-brand-bg"
        >
          <Plus className="h-4 w-4" /> Dodaj stavku
        </button>
        <div className="flex gap-6 text-sm">
          <span className="text-ink-muted">
            Iznos: <b className="text-ink tabular-nums">{km(ukupno.iznos)}</b>
          </span>
          <span className="text-ink-muted">
            PDV: <b className="text-ink tabular-nums">{km(ukupno.pdv)}</b>
          </span>
          <span className="text-ink-muted">
            Za plaćanje: <b className="text-ink tabular-nums">{km(ukupno.zaPlacanje)}</b>
          </span>
        </div>
      </div>

      <PorukaGreska tekst={greska} />

      <div className="mt-5 flex justify-end gap-3 border-t border-ink-line/60 pt-4">
        <button
          type="button"
          onClick={onZatvori}
          className="rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
        >
          Odustani
        </button>
        <button
          type="button"
          onClick={sacuvaj}
          className="rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90"
        >
          Sačuvaj račun
        </button>
      </div>
    </Modal>
  );
}
