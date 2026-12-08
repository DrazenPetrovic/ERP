import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { MaliSpiner } from "./Forma";

// Prozor preko ekrana; zatvara se na X, Escape ili klik van prozora
export function Modal({
  naslov,
  onZatvori,
  children,
  sirina = "max-w-3xl",
  ucitava = false,
}: {
  naslov: string;
  onZatvori: () => void;
  children: ReactNode;
  sirina?: string;
  /** Sadržaj se učitava – mali spiner iza naslova */
  ucitava?: boolean;
}) {
  useEffect(() => {
    const naTipku = (e: KeyboardEvent) => e.key === "Escape" && onZatvori();
    window.addEventListener("keydown", naTipku);
    return () => window.removeEventListener("keydown", naTipku);
  }, [onZatvori]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-brand-dark/40 p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onZatvori()}
    >
      {/* Plava ivica + zaglavlje u glavnoj boji, da se prozor jasno odvoji od stranice */}
      <div
        className={`w-full ${sirina} overflow-hidden rounded-2xl border-2 border-brand bg-white shadow-2xl ring-4 ring-brand/20`}
      >
        <div className="flex items-center justify-between border-b-2 border-brand/30 bg-brand/10 px-6 py-4">
          <h2 className="text-lg font-semibold text-brand-dark">
            {naslov}
            <MaliSpiner aktivan={ucitava} />
          </h2>
          <button
            type="button"
            onClick={onZatvori}
            className="rounded-lg p-1 text-ink-muted hover:bg-brand-bg hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
