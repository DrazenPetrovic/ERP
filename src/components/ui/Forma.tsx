import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";

// Zajednički elementi formi (unos artikala, partnera, ...)

export const inputKlasa =
  "w-full rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

/** Mali spiner koji stoji odmah iza labele/naslova na koji se odnosi */
export function MaliSpiner({ aktivan }: { aktivan: boolean }) {
  if (!aktivan) return null;
  // Mirni prsten: svijetli krug + jedan plavi luk, sporo okretanje;
  // pojavi se tek poslije 250 ms, pa kratka učitavanja ne bljesnu
  return (
    <span
      role="status"
      aria-label="Učitavanje"
      className="ml-1.5 inline-block h-3 w-3 animate-spiner-mali rounded-full border-2 border-brand/20 border-t-brand align-[-1px]"
    />
  );
}

export function Polje({
  label,
  obavezno,
  ucitava = false,
  centar = false,
  children,
}: {
  label: string;
  obavezno?: boolean;
  /** Labela centrirana iznad polja (uska polja u redu za unos) */
  centar?: boolean;
  /** Podaci za ovo polje se učitavaju – mali spiner iza labele */
  ucitava?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span
        className={`mb-1 block text-sm font-medium text-ink ${centar ? "text-center" : ""}`}
      >
        {label}
        {obavezno && <span className="text-danger"> *</span>}
        <MaliSpiner aktivan={ucitava} />
      </span>
      {children}
    </label>
  );
}

export function Odjeljak({
  naslov,
  children,
}: {
  naslov: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {naslov}
      </h2>
      {children}
    </section>
  );
}

export function PorukaUspjeh({ tekst }: { tekst: string }) {
  if (!tekst) return null;
  return (
    <div className="mt-4 flex items-center gap-2 rounded-lg bg-ok/10 px-4 py-3 text-sm text-ok">
      <CheckCircle2 className="h-4 w-4 shrink-0" />
      {tekst}
    </div>
  );
}

export function PorukaGreska({ tekst }: { tekst: string }) {
  if (!tekst) return null;
  return (
    <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
      {tekst}
    </div>
  );
}
