import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { BRAND } from "../../config/brand";
import { datum, km } from "../../utils/brojevi";
import { nazivNacina } from "../../components/racuni/obracunRacuna";
import { datumVrijeme } from "./racunStampaPomoc";

// Zajednički dijelovi A4 šablona računa (VP i MP) – po uzoru na RacunA4 iz
// KANCELARIJA_WEB. Boje samo iz palete; štampa je najčešće crno-bijela, pa
// je skoro sve u tamnim tonovima (ink, brand-dark).

export interface FirmaStampa {
  naziv: string;
  jib: string | null;
  pdv_broj: string | null;
  adresa: string | null;
  grad: string | null;
  telefon: string | null;
  email: string | null;
}

export interface RacunStampaZaglavlje {
  id: number;
  vrsta_racuna: "VP" | "MP";
  broj: number;
  godina: number;
  datum_racuna: string;
  datum_valute: string;
  nacin_placanja: string;
  kupac: string | null;
  kupac_puni_naziv: string | null;
  kupac_jib: string | null;
  kupac_pdv_broj: string | null;
  kupac_adresa: string | null;
  kupac_postanski_broj: string | null;
  kupac_mjesto: string | null;
  magacin: string;
  osnovica: string;
  iznos_pdv: string;
  za_placanje: string;
  status: "zakljucen" | "storniran";
  storno_za: string | null;
  original_fiskalni_broj: string | null;
  fiskalni_status: string;
  fiskalni_broj: string | null;
  fiskalni_brojac: string | null;
  fiskalno_vrijeme: string | null;
  fiskalni_url: string | null;
  napomena: string | null;
}

export interface RacunStampaStavka {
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

export interface RacunStampaPodaci {
  racun: RacunStampaZaglavlje;
  stavke: RacunStampaStavka[];
  firma: FirmaStampa | null;
  fakturisao: string | null;
}

/** A4 list: 210 mm širine, najmanje 297 mm visine; podnožje uvijek na dnu */
export function A4Strana({ children, firma }: { children: ReactNode; firma: FirmaStampa | null }) {
  return (
    <div
      className="relative bg-white text-ink"
      style={{
        width: "210mm",
        minHeight: "297mm",
        boxSizing: "border-box",
        padding: "10mm 12mm 24mm",
        fontFamily: "Arial, sans-serif",
        fontSize: 12,
      }}
    >
      {children}
      <div
        className="absolute inset-x-0 bottom-0 flex flex-col items-center justify-center gap-1.5"
        style={{ height: "18mm" }}
      >
        <div className="h-0.5 w-[85%] bg-brand-dark" />
        <span className="text-[10px] text-ink-muted">
          {firma?.naziv ? `${firma.naziv} · ` : ""}
          Dokument izrađen u programu {BRAND.name}
        </span>
      </div>
    </div>
  );
}

/** Zaglavlje: firma lijevo, naziv i broj dokumenta desno */
export function ZaglavljeFirme({
  firma,
  naslov,
  r,
}: {
  firma: FirmaStampa | null;
  naslov: string;
  r: RacunStampaZaglavlje;
}) {
  const oznaka = `${r.vrsta_racuna} ${r.broj}/${r.godina}`;
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-brand-dark pb-3">
      <div className="min-w-0">
        <div className="text-[17px] font-extrabold text-brand-dark">
          {firma?.naziv ?? "—"}
        </div>
        {(firma?.adresa || firma?.grad) && (
          <div className="mt-0.5 text-[11px]">
            {[firma?.adresa, firma?.grad].filter(Boolean).join(", ")}
          </div>
        )}
        <div className="mt-0.5 text-[11px]">
          {firma?.jib && <>JIB: {firma.jib}</>}
          {firma?.pdv_broj && <>&nbsp;&nbsp;PDV broj: {firma.pdv_broj}</>}
        </div>
        {(firma?.telefon || firma?.email) && (
          <div className="mt-0.5 text-[11px] text-ink-muted">
            {[firma?.telefon && `Tel: ${firma.telefon}`, firma?.email].filter(Boolean).join("  ·  ")}
          </div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          {r.storno_za ? `Storno – ${naslov}` : naslov}
        </div>
        <div className="text-[22px] font-extrabold leading-tight text-brand-dark">{oznaka}</div>
        {r.storno_za && (
          <div className="mt-1 text-[11px] font-bold">Stornira račun {r.storno_za}</div>
        )}
      </div>
    </div>
  );
}

/** QR kod za provjeru fiskalnog računa (iz verificationUrl) */
function FiskalniQr({ url }: { url: string }) {
  const [slika, setSlika] = useState("");
  useEffect(() => {
    let otkazano = false;
    QRCode.toDataURL(url, { margin: 0, width: 240, errorCorrectionLevel: "M" })
      .then((s) => !otkazano && setSlika(s))
      .catch(() => !otkazano && setSlika(""));
    return () => {
      otkazano = true;
    };
  }, [url]);
  if (!slika) return null;
  return <img src={slika} alt="QR kod za provjeru" style={{ width: 110, height: 110 }} />;
}

function Red({ naziv, children }: { naziv: string; children: ReactNode }) {
  return (
    <div className="mb-0.5">
      <span className="font-bold text-brand-dark">{naziv}: </span>
      {children}
    </div>
  );
}

/**
 * Drugi red: kupac lijevo | datumi i fiskalni podaci (+ QR) desno.
 * VP prikazuje i valutu; MP bez kupca piše "Razni kupac".
 */
export function KupacIDatumi({ r, firma }: { r: RacunStampaZaglavlje; firma: FirmaStampa | null }) {
  const jeVP = r.vrsta_racuna === "VP";
  const fiskalizovan = r.fiskalni_status === "fiskalizovan";
  return (
    <div className="mt-4 flex items-stretch gap-4">
      <div className="w-1/2 rounded border border-ink-line p-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Kupac</div>
        {r.kupac ? (
          <>
            <div className="mt-1 text-[14px] font-extrabold text-brand-dark">
              {r.kupac_puni_naziv || r.kupac}
            </div>
            {(r.kupac_adresa || r.kupac_mjesto) && (
              <div className="mt-0.5 text-[11px]">
                {[r.kupac_adresa, [r.kupac_postanski_broj, r.kupac_mjesto].filter(Boolean).join(" ")]
                  .filter(Boolean)
                  .join(", ")}
              </div>
            )}
            <div className="mt-0.5 text-[11px]">
              {r.kupac_jib && <>JIB: {r.kupac_jib}</>}
              {r.kupac_pdv_broj && <>&nbsp;&nbsp;PDV broj: {r.kupac_pdv_broj}</>}
            </div>
          </>
        ) : (
          <div className="mt-1 text-[14px] font-extrabold text-brand-dark">Razni kupac</div>
        )}
      </div>

      <div className="flex w-1/2 items-start justify-between gap-3 text-[11px]">
        <div>
          <Red naziv="Datum izdavanja">{datum(r.datum_racuna)}</Red>
          {firma?.grad && <Red naziv="Mjesto izdavanja">{firma.grad}</Red>}
          <Red naziv="Datum isporuke">{datum(r.datum_racuna)}</Red>
          {jeVP && <Red naziv="Valuta plaćanja">{datum(r.datum_valute)}</Red>}
          <Red naziv="Način plaćanja">{nazivNacina(r.nacin_placanja)}</Red>
          {fiskalizovan ? (
            <>
              <Red naziv="PFR broj">{r.fiskalni_broj}</Red>
              {r.fiskalni_brojac && <Red naziv="Brojač">{r.fiskalni_brojac}</Red>}
              {r.fiskalno_vrijeme && (
                <Red naziv="PFR vrijeme">{datumVrijeme(r.fiskalno_vrijeme)}</Red>
              )}
              {r.storno_za && r.original_fiskalni_broj && (
                <Red naziv="Referentni dokument">{r.original_fiskalni_broj}</Red>
              )}
            </>
          ) : (
            <div className="mt-1 font-bold text-danger">
              {r.fiskalni_status === "bez_fiskalizacije"
                ? "Dokument se ne fiskalizuje"
                : "Račun nije fiskalizovan"}
            </div>
          )}
        </div>
        {fiskalizovan && r.fiskalni_url && <FiskalniQr url={r.fiskalni_url} />}
      </div>
    </div>
  );
}

/** Rekapitulacija desno dole: redovi + ukupno za plaćanje */
export function Rekapitulacija({
  redovi,
  ukupno,
}: {
  redovi: { naziv: string; iznos: number | string }[];
  ukupno: number | string;
}) {
  return (
    <table className="w-full border-collapse text-[11px]" data-pdf-red>
      <tbody>
        {redovi.map((x) => (
          <tr key={x.naziv}>
            <td className="py-0.5 text-ink-muted">{x.naziv}</td>
            <td className="py-0.5 text-right tabular-nums">{km(x.iznos)} KM</td>
          </tr>
        ))}
        <tr className="border-t-2 border-brand-dark">
          <td className="pt-1.5 text-[13px] font-extrabold">Za plaćanje</td>
          <td className="pt-1.5 text-right text-[15px] font-extrabold tabular-nums text-brand-dark">
            {km(ukupno)} KM
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** Okvir za napomenu (prazan okvir ostaje za ručni upis) */
export function Napomena({ tekst }: { tekst: string | null }) {
  return (
    <div className="min-h-[70px] rounded border border-ink-line px-2 pb-2 pt-1" data-pdf-red>
      <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Napomena</div>
      {tekst && <div className="mt-1 whitespace-pre-line text-[12px]">{tekst}</div>}
    </div>
  );
}

/** Potpisi: naslov, linija, M.P. ispod */
export function Potpisi({ polja }: { polja: { naziv: string; ime?: string | null }[] }) {
  return (
    <div className="mt-10 flex justify-between gap-8" data-pdf-red>
      {polja.map((p) => (
        <div key={p.naziv} className="w-[35%] text-center">
          <div className="text-[11px] font-bold text-brand-dark">{p.naziv}</div>
          <div className="mt-1 h-4 text-[11px]">{p.ime ?? ""}</div>
          <div className="mt-4 border-t border-ink" />
          <div className="mt-1.5 text-[11px] font-bold text-ink-muted">M.P.</div>
        </div>
      ))}
    </div>
  );
}

// Zajednički stilovi tabele stavki
export const TH =
  "bg-brand-dark px-1.5 py-1 text-[9px] font-bold uppercase tracking-wide text-white";
export const TD = "border-b border-ink-line px-1.5 py-1 align-middle text-[11px]";
