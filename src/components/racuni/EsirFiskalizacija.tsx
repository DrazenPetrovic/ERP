import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  KeyRound,
  Loader2,
  Printer,
  RotateCw,
  XCircle,
} from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import {
  EsirBezOdgovora,
  izdajRacun,
  jePotrebanPin,
  jeZakljucanZbogPina,
  podesavanjeUredjaja,
  preuzmiPinIzKonfiguracije,
  preuzmiStatus,
  proveriDostupnost,
  proveriPoRequestId,
  unesiPin,
  type EsirInvoiceResponse,
  type EsirUredjaj,
} from "../../utils/esir";
import { inputKlasa } from "../ui/Forma";
import { Modal } from "../ui/Modal";

interface EsirZahtjev {
  uredjaj: EsirUredjaj;
  requestId: string;
  body: unknown;
  /** Uređaj je upisan u .env_esir */
  podesen: boolean;
  /** Test režim (ESIR_SAMO_JSON=1) – ništa se ne šalje */
  samoJson: boolean;
}

// Zašto se prikazuje JSON umjesto slanja na ESIR
type RazlogJson = "test" | "nijePodesen" | "nedostupan" | "greska";

const NASLOV_JSON: Record<RazlogJson, string> = {
  test: "Test režim (ESIR_SAMO_JSON=1) – račun NIJE poslat na ESIR.",
  nijePodesen:
    "ESIR za ovu vrstu računa nije podešen (.env_esir) – račun NIJE poslat.",
  nedostupan: "ESIR nije dostupan – račun NIJE fiskalizovan.",
  greska: "Zahtjev koji je poslat na ESIR:",
};

type Faza =
  | { tip: "rad"; korak: string }
  | { tip: "pin"; nacin: "potvrda" | "rucno"; greska?: string }
  | { tip: "greska"; poruka: string; mozePonovo: boolean }
  | { tip: "json"; razlog: RazlogJson }
  | { tip: "upisNeuspio"; odgovor: EsirInvoiceResponse; poruka: string }
  | { tip: "gotovo"; odgovor: EsirInvoiceResponse; upozorenje: string | null };

/**
 * Fiskalizacija jednog računa (ili refundacija storna) preko ESIR-a:
 * zahtjev sa servera -> provjera uređaja -> PIN ako treba -> slanje ->
 * upis rezultata u bazu. Pokreće se odmah po otvaranju.
 */
export function EsirFiskalizacija({
  racunId,
  oznaka,
  onZatvori,
}: {
  racunId: number;
  /** npr. "Račun MP 12/2026" */
  oznaka: string;
  /** fiskalizovan = true ako je račun fiskalizovan */
  onZatvori: (fiskalizovan: boolean) => void;
}) {
  const [faza, setFaza] = useState<Faza>({
    tip: "rad",
    korak: "Priprema zahtjeva...",
  });
  const [pin, setPin] = useState("");
  const [pinSlanje, setPinSlanje] = useState(false);
  const [imaPinUKonfiguraciji, setImaPinUKonfiguraciji] = useState(false);
  const [kopirano, setKopirano] = useState(false);
  const zahtjev = useRef<EsirZahtjev | null>(null);
  const radi = useRef(false);

  const upisi = (tijelo: object) =>
    apiPost(`/api/racuni/${racunId}/fiskalizacija`, tijelo);

  // Neuspjeh se upisuje u bazu (status "greska"), da se vidi u pregledu
  const neuspjeh = async (poruka: string, mozePonovo = true) => {
    try {
      await upisi({ uspjesno: false, greska: poruka });
    } catch {
      /* upis greške nije bitan koliko poruka korisniku */
    }
    setFaza({ tip: "greska", poruka, mozePonovo });
  };

  const uspjeh = async (
    odgovor: EsirInvoiceResponse,
    upozorenje: string | null,
  ) => {
    setFaza({ tip: "rad", korak: "Upis fiskalnog broja..." });
    try {
      await upisi({ uspjesno: true, odgovor });
      setFaza({ tip: "gotovo", odgovor, upozorenje });
    } catch (e) {
      setFaza({ tip: "upisNeuspio", odgovor, poruka: (e as Error).message });
    }
  };

  // Slanje računa; bez odgovora – provjera po RequestId (da se ne fiskalizuje dvaput)
  const posalji = async () => {
    const z = zahtjev.current!;
    setFaza({ tip: "rad", korak: "Slanje na ESIR..." });
    try {
      const r = await izdajRacun(z.uredjaj, z.body, z.requestId);
      await uspjeh(r.odgovor, r.upozorenje);
    } catch (e) {
      if (e instanceof EsirBezOdgovora) {
        setFaza({
          tip: "rad",
          korak: "ESIR nije odgovorio – provjera da li je račun ipak izdat...",
        });
        try {
          const ranije = await proveriPoRequestId(z.uredjaj, z.requestId);
          if (ranije) return uspjeh(ranije, null);
        } catch {
          /* provjera nije uspjela – javlja se greška ispod */
        }
        return neuspjeh(
          "ESIR nije odgovorio. Provjerite uređaj i pokušajte ponovo.",
        );
      }
      return neuspjeh((e as Error).message);
    }
  };

  const pokreni = useCallback(async () => {
    if (radi.current) return;
    radi.current = true;
    try {
      setFaza({ tip: "rad", korak: "Priprema zahtjeva..." });
      let z: EsirZahtjev;
      try {
        z = await apiGet<EsirZahtjev>(`/api/racuni/${racunId}/esir-zahtjev`);
      } catch (e) {
        // Npr. ESIR nije podešen – račun ostaje "čeka", ne upisuje se greška
        return setFaza({
          tip: "greska",
          poruka: (e as Error).message,
          mozePonovo: false,
        });
      }
      zahtjev.current = z;
      // Test režim i nepodešen uređaj: samo JSON, račun ostaje "čeka"
      if (z.samoJson) return setFaza({ tip: "json", razlog: "test" });
      if (!z.podesen) return setFaza({ tip: "json", razlog: "nijePodesen" });
      setImaPinUKonfiguraciji(!!(await podesavanjeUredjaja(z.uredjaj))?.imaPin);

      setFaza({ tip: "rad", korak: "Provjera ESIR uređaja..." });
      if (!(await proveriDostupnost(z.uredjaj))) {
        // Greška se upisuje u bazu, a operater vidi JSON koji bi otišao
        try {
          await upisi({ uspjesno: false, greska: "ESIR nije dostupan." });
        } catch {
          /* upis greške nije bitan koliko prikaz */
        }
        return setFaza({ tip: "json", razlog: "nedostupan" });
      }

      let status;
      try {
        status = await preuzmiStatus(z.uredjaj);
      } catch (e) {
        return neuspjeh((e as Error).message);
      }
      if (jePotrebanPin(status)) {
        return setFaza({
          tip: "pin",
          nacin: jeZakljucanZbogPina(z.uredjaj) ? "rucno" : "potvrda",
        });
      }
      await posalji();
    } finally {
      radi.current = false;
    }
    // posalji/neuspjeh/uspjeh koriste samo racunId i ref-ove
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [racunId]);

  useEffect(() => {
    void pokreni();
  }, [pokreni]);

  const posaljiPin = async (automatski: boolean) => {
    const z = zahtjev.current;
    if (!z) return;
    setPinSlanje(true);
    try {
      const vrijednost = automatski
        ? await preuzmiPinIzKonfiguracije(z.uredjaj)
        : pin.trim();
      const r = await unesiPin(z.uredjaj, vrijednost, {
        rucniUnos: !automatski,
      });
      if (!r.uspjesno) {
        setFaza({
          tip: "pin",
          nacin: "rucno",
          greska: automatski
            ? `Automatski unos nije uspio: ${r.poruka}. Unesite PIN ručno.`
            : r.poruka,
        });
        return;
      }
      setPin("");
      await posalji();
    } catch (e) {
      setFaza({ tip: "pin", nacin: "rucno", greska: (e as Error).message });
    } finally {
      setPinSlanje(false);
    }
  };

  const stampajSliku = (png: string) => {
    const w = window.open("", "_blank", "width=480,height=720");
    if (!w) return;
    w.document.write(
      `<html><head><title>${oznaka}</title></head><body style="margin:0">` +
        `<img src="data:image/png;base64,${png}" style="width:100%" onload="window.print()"/>` +
        `</body></html>`,
    );
    w.document.close();
  };

  const jsonTekst = () =>
    JSON.stringify(zahtjev.current?.body ?? null, null, 2);

  const kopiraj = async () => {
    try {
      await navigator.clipboard.writeText(jsonTekst());
      setKopirano(true);
      setTimeout(() => setKopirano(false), 2000);
    } catch {
      /* clipboard nije dozvoljen – ostaje preuzimanje */
    }
  };

  const preuzmi = () => {
    const url = URL.createObjectURL(
      new Blob([jsonTekst()], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${zahtjev.current?.requestId ?? "esir"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fiskalizovan = faza.tip === "gotovo" || faza.tip === "upisNeuspio";
  const zatvori = () =>
    faza.tip !== "rad" && !pinSlanje && onZatvori(fiskalizovan);

  return (
    <Modal
      naslov={`Fiskalizacija – ${oznaka}`}
      onZatvori={zatvori}
      sirina={faza.tip === "json" ? "max-w-3xl" : "max-w-lg"}
    >
      {faza.tip === "rad" && (
        <div className="flex items-center gap-3 text-sm text-ink">
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
          {faza.korak}
        </div>
      )}

      {faza.tip === "pin" && (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 font-medium text-ink">
            <KeyRound className="h-4 w-4 text-brand" /> ESIR traži PIN
            bezbjednosnog elementa.
          </p>
          {faza.greska && <p className="text-danger">{faza.greska}</p>}
          {faza.nacin === "potvrda" && imaPinUKonfiguraciji ? (
            <>
              <p className="text-ink-muted">
                Program može poslati PIN iz podešavanja (.env_esir). Poslati ga?
              </p>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setFaza({ tip: "pin", nacin: "rucno" })}
                  disabled={pinSlanje}
                  className="rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
                >
                  Unijeću ručno
                </button>
                <button
                  type="button"
                  onClick={() => void posaljiPin(true)}
                  disabled={pinSlanje}
                  className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand/90 disabled:opacity-60"
                >
                  {pinSlanje && <Loader2 className="h-4 w-4 animate-spin" />}
                  Pošalji PIN
                </button>
              </div>
            </>
          ) : (
            <>
              <input
                className={inputKlasa}
                type="password"
                inputMode="numeric"
                autoFocus
                placeholder="PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && pin.trim() && void posaljiPin(false)
                }
              />
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => onZatvori(false)}
                  disabled={pinSlanje}
                  className="rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
                >
                  Kasnije
                </button>
                <button
                  type="button"
                  onClick={() => void posaljiPin(false)}
                  disabled={pinSlanje || !pin.trim()}
                  className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand/90 disabled:opacity-60"
                >
                  {pinSlanje && <Loader2 className="h-4 w-4 animate-spin" />}
                  Potvrdi PIN
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {faza.tip === "greska" && (
        <div className="space-y-4 text-sm">
          <p className="flex items-start gap-2 text-danger">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {faza.poruka}
          </p>
          <p className="text-ink-muted">
            Račun je sačuvan. Fiskalizacija se može ponoviti i kasnije iz
            pregleda računa.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => onZatvori(false)}
              className="rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
            >
              Zatvori
            </button>
            {zahtjev.current && (
              <button
                type="button"
                onClick={() => setFaza({ tip: "json", razlog: "greska" })}
                className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
              >
                <FileJson className="h-4 w-4" /> Prikaži JSON
              </button>
            )}
            {faza.mozePonovo && (
              <button
                type="button"
                onClick={() => void pokreni()}
                className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand/90"
              >
                <RotateCw className="h-4 w-4" /> Pokušaj ponovo
              </button>
            )}
          </div>
        </div>
      )}

      {faza.tip === "json" && zahtjev.current && (
        <div className="space-y-3 text-sm">
          <p
            className={`flex items-start gap-2 font-medium ${
              faza.razlog === "test" ? "text-brand" : "text-danger"
            }`}
          >
            <FileJson className="mt-0.5 h-4 w-4 shrink-0" />
            {NASLOV_JSON[faza.razlog]}
          </p>
          <p className="text-ink-muted">
            POST <span className="font-mono">/api/invoices</span> · RequestId{" "}
            <span className="font-mono text-ink">
              {zahtjev.current.requestId}
            </span>
            {faza.razlog !== "greska" &&
              " · račun je sačuvan i čeka fiskalizaciju (može se ponoviti iz pregleda)."}
          </p>
          <pre className="max-h-[50vh] overflow-auto rounded-lg border border-ink-line bg-brand-bg p-3 font-mono text-xs text-ink">
            {jsonTekst()}
          </pre>
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => void kopiraj()}
              className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
            >
              <Copy className="h-4 w-4" /> {kopirano ? "Kopirano" : "Kopiraj"}
            </button>
            <button
              type="button"
              onClick={preuzmi}
              className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
            >
              <Download className="h-4 w-4" /> Preuzmi .json
            </button>
            {faza.razlog === "nedostupan" && (
              <button
                type="button"
                onClick={() => void pokreni()}
                className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
              >
                <RotateCw className="h-4 w-4" /> Pokušaj ponovo
              </button>
            )}
            <button
              type="button"
              onClick={() => onZatvori(false)}
              className="rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand/90"
            >
              Zatvori
            </button>
          </div>
        </div>
      )}

      {faza.tip === "upisNeuspio" && (
        <div className="space-y-4 text-sm">
          <p className="text-danger">
            Račun JE fiskalizovan (broj <b>{faza.odgovor.invoiceNumber}</b>),
            ali upis u bazu nije uspio: {faza.poruka}
          </p>
          <p className="text-ink-muted">
            Ne izdajite račun ponovo. Ponovite upis; ako ni to ne uspije,
            kasnija fiskalizacija iz pregleda vraća isti fiskalni račun (isti
            RequestId).
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void uspjeh(faza.odgovor, null)}
              className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand/90"
            >
              <RotateCw className="h-4 w-4" /> Ponovi upis
            </button>
          </div>
        </div>
      )}

      {faza.tip === "gotovo" && (
        <div className="space-y-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-ok">
            <CheckCircle2 className="h-5 w-5" /> Fiskalizovano:{" "}
            {faza.odgovor.invoiceNumber}
          </p>
          {faza.upozorenje && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-danger">
              Uređaj javlja: {faza.upozorenje} (isječak možda nije odštampan)
            </p>
          )}
          {faza.odgovor.invoiceImagePngBase64 && (
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-ink-line/60 p-2">
              <img
                alt="Fiskalni račun"
                className="mx-auto"
                src={`data:image/png;base64,${faza.odgovor.invoiceImagePngBase64}`}
              />
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            {faza.odgovor.verificationUrl && (
              <a
                href={faza.odgovor.verificationUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
              >
                <ExternalLink className="h-4 w-4" /> Provjera računa
              </a>
            )}
            {faza.odgovor.invoiceImagePngBase64 && (
              <button
                type="button"
                onClick={() =>
                  stampajSliku(faza.odgovor.invoiceImagePngBase64!)
                }
                className="flex items-center gap-2 rounded-lg border border-ink-line px-4 py-2 text-ink hover:bg-brand-bg"
              >
                <Printer className="h-4 w-4" /> Štampaj
              </button>
            )}
            <button
              type="button"
              onClick={() => onZatvori(true)}
              className="rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand/90"
            >
              Zatvori
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
