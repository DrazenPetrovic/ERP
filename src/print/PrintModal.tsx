import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, FileDown, Loader2, Printer, X, ZoomIn, ZoomOut } from "lucide-react";
import { pdfIzElementa } from "../utils/pdfIzElementa";
import {
  bytesToBase64,
  getPrintServiceStatus,
  mapPrintError,
  sendPrintJob,
  type PrintServiceStatus,
} from "../utils/printService";

// Pregled i štampa dokumenta – po uzoru na PrintModal iz KANCELARIJA_WEB.
// Uvijek A4, uspravno (računi VP i MP).
//   Štampaj: ako radi lokalni print servis -> PDF direktno na štampač,
//            inače sistemski dijalog preglednika (štampa ili "Sačuvaj kao PDF").
//   Sačuvaj kao PDF: PDF se pravi u pregledniku i preuzima.

const MM_TO_PX = 3.7795;
const PAPIR_W = 210 * MM_TO_PX;
const PAPIR_H = 297 * MM_TO_PX;

export interface PrintModalProps {
  /** Naslov prozora i naziv PDF fajla */
  naslov: string;
  /** Dokument (A4 šablon) */
  sadrzaj: ReactNode;
  onZatvori: () => void;
  kopija?: number;
}

export function PrintModal({ naslov, sadrzaj, onZatvori, kopija = 1 }: PrintModalProps) {
  const [zoom, setZoom] = useState(0.8);
  const [status, setStatus] = useState<PrintServiceStatus | null>(null);
  const [provjera, setProvjera] = useState(true);
  const [greska, setGreska] = useState("");
  const [radi, setRadi] = useState<"" | "stampa" | "pdf">("");
  const [uspjeh, setUspjeh] = useState(false);
  const [visina, setVisina] = useState(0);
  const izvorRef = useRef<HTMLDivElement | null>(null);
  const [printRoot, setPrintRoot] = useState<HTMLElement | null>(null);

  // Kontejner za štampu iz preglednika (vidi index.css, #print-root)
  useEffect(() => {
    const el = document.createElement("div");
    el.id = "print-root";
    document.body.appendChild(el);
    setPrintRoot(el);
    return () => {
      document.body.removeChild(el);
    };
  }, []);

  useEffect(() => {
    const el = izvorRef.current;
    if (!el) return;
    const mjeri = () => setVisina(el.scrollHeight);
    mjeri();
    const o = new ResizeObserver(mjeri);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const ucitajStatus = async () => {
    setProvjera(true);
    try {
      const s = await getPrintServiceStatus();
      setStatus(s);
      return s;
    } catch {
      setStatus(null);
      return null;
    } finally {
      setProvjera(false);
    }
  };

  useEffect(() => {
    void ucitajStatus();
  }, []);

  // Escape zatvara samo ovaj prozor, ne i prozor računa ispod njega
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!radi) onZatvori();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [radi, onZatvori]);

  const servisSpreman = (s: PrintServiceStatus | null) =>
    !!s && s.serviceActive && s.pdfRendererActive;

  const brojStrana = visina > 0 ? Math.max(1, Math.ceil(visina / PAPIR_H - 0.001)) : 1;

  const napraviPdf = async () => {
    if (!izvorRef.current) throw { code: "INVALID_REQUEST" };
    // Pusti preglednik da iscrta "Kreiranje..." prije html2canvas-a
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return pdfIzElementa(izvorRef.current, { format: "A4", orientation: "portrait" });
  };

  const stampaPreglednika = () => {
    document.getElementById("__okvir_print_page__")?.remove();
    const style = document.createElement("style");
    style.id = "__okvir_print_page__";
    style.textContent = "@media print { @page { size: A4 portrait; margin: 0; } }";
    document.head.appendChild(style);
    window.print();
    setTimeout(() => document.getElementById("__okvir_print_page__")?.remove(), 1500);
  };

  const stampaj = async () => {
    setGreska("");
    const s = status && !provjera ? status : await ucitajStatus();
    if (!servisSpreman(s)) {
      stampaPreglednika();
      return;
    }
    const stampac = s!.defaultPrinter.trim() || s!.printers[0] || "";
    if (!stampac) {
      setGreska(mapPrintError("PRINTER_NOT_FOUND"));
      return;
    }
    setRadi("stampa");
    try {
      const pdf = await napraviPdf();
      await sendPrintJob({
        appId: "okvir",
        mode: "pdf",
        paperSize: "A4",
        orientation: "portrait",
        printerName: stampac,
        copies: kopija,
        documentType: "racun",
        documentBase64: bytesToBase64(new Uint8Array(pdf.output("arraybuffer"))),
      });
      setUspjeh(true);
      setTimeout(onZatvori, 1500);
    } catch (e) {
      const code =
        typeof e === "object" && e !== null && "code" in e
          ? String((e as { code: unknown }).code)
          : undefined;
      setGreska(mapPrintError(code));
    } finally {
      setRadi("");
    }
  };

  const sacuvajPdf = async () => {
    setGreska("");
    setRadi("pdf");
    try {
      const pdf = await napraviPdf();
      pdf.save(`${naslov.trim().replace(/[\\/:*?"<>|]+/g, "_") || "dokument"}.pdf`);
    } catch {
      setGreska("Greška prilikom kreiranja PDF-a.");
    } finally {
      setRadi("");
    }
  };

  const spreman = servisSpreman(status);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-ink/60"
      onClick={(e) => e.target === e.currentTarget && !radi && onZatvori()}
    >
      <div
        className="relative flex flex-col overflow-hidden rounded-2xl border-2 border-brand bg-white shadow-2xl"
        style={{ width: 980, maxWidth: "95vw", height: "96vh" }}
      >
        {(radi || uspjeh) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/90">
            <div className="flex flex-col items-center gap-3">
              {uspjeh ? (
                <CheckCircle2 className="h-12 w-12 text-ok" />
              ) : (
                <Loader2 className="h-12 w-12 animate-spin text-brand" />
              )}
              <p className="text-sm font-semibold text-ink">
                {uspjeh
                  ? "Poslato na štampu"
                  : radi === "pdf"
                    ? "Kreiranje PDF-a…"
                    : "Štampanje u toku…"}
              </p>
            </div>
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between bg-brand-dark px-6 py-3.5 text-white">
          <div className="flex items-center gap-3">
            <Printer className="h-4 w-4" />
            <span className="text-sm font-semibold">{naslov}</span>
          </div>
          <button
            type="button"
            onClick={onZatvori}
            disabled={!!radi}
            className="text-white/70 hover:text-white"
            aria-label="Zatvori"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Pregled */}
          <div className="flex flex-1 items-start justify-center overflow-auto bg-ink-line p-8">
            <div
              className="shrink-0 overflow-hidden bg-white shadow-xl"
              style={{ width: PAPIR_W * zoom, height: Math.max(visina, PAPIR_H) * zoom }}
            >
              <div
                style={{
                  width: PAPIR_W,
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                }}
              >
                {sadrzaj}
              </div>
            </div>
          </div>

          {/* Komande */}
          <div className="flex w-56 shrink-0 flex-col gap-5 border-l border-ink-line p-5">
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                Zoom
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-ink-line hover:bg-brand-bg"
                >
                  <ZoomOut className="h-3.5 w-3.5 text-ink-muted" />
                </button>
                <span className="flex-1 text-center text-sm font-semibold">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-ink-line hover:bg-brand-bg"
                >
                  <ZoomIn className="h-3.5 w-3.5 text-ink-muted" />
                </button>
              </div>
            </div>

            <div className="space-y-1 text-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Papir</p>
              <p className="font-semibold">A4, uspravno</p>
              <p className="text-ink-muted">
                Strana: <span className="font-semibold text-ink">{brojStrana}</span>
              </p>
            </div>

            <div className="mt-auto space-y-2">
              <div className="rounded-xl border border-ink-line p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                    Print servis
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      provjera
                        ? "bg-brand-bg text-ink-muted"
                        : spreman
                          ? "bg-ok/10 text-ok"
                          : "bg-danger/10 text-danger"
                    }`}
                  >
                    {provjera ? "…" : spreman ? "AKTIVAN" : "NIJE POKRENUT"}
                  </span>
                </div>
                {!provjera && spreman && status?.defaultPrinter && (
                  <p className="mt-1.5 truncate text-[11px] text-ink-muted" title={status.defaultPrinter}>
                    {status.defaultPrinter}
                  </p>
                )}
                {greska && <p className="mt-1.5 text-[11px] text-danger">{greska}</p>}
              </div>

              <button
                type="button"
                onClick={() => void stampaj()}
                disabled={!!radi}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand/90 disabled:opacity-60"
              >
                <Printer className="h-4 w-4" /> Štampaj
              </button>
              <button
                type="button"
                onClick={() => void sacuvajPdf()}
                disabled={!!radi}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-brand px-4 py-2.5 text-sm font-semibold text-brand hover:bg-brand/10 disabled:opacity-60"
              >
                <FileDown className="h-4 w-4" /> Sačuvaj kao PDF
              </button>
              <button
                type="button"
                onClick={onZatvori}
                disabled={!!radi}
                className="w-full rounded-xl border border-ink-line px-4 py-2 text-sm text-ink-muted hover:bg-brand-bg disabled:opacity-60"
              >
                Zatvori
              </button>
            </div>

            <p className="text-center text-[10px] leading-relaxed text-ink-muted">
              Bez print servisa otvara se dijalog preglednika za štampu
            </p>
          </div>
        </div>

        {/* Izvor za PDF – van ekrana, pune veličine */}
        <div
          style={{
            position: "fixed",
            left: -10000,
            top: 0,
            width: PAPIR_W,
            opacity: 0,
            pointerEvents: "none",
            zIndex: -1,
          }}
        >
          <div ref={izvorRef} style={{ width: PAPIR_W, background: "white" }}>
            {sadrzaj}
          </div>
        </div>
      </div>

      {printRoot && createPortal(sadrzaj, printRoot)}
    </div>,
    document.body,
  );
}
