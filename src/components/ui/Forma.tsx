import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";

// Zajednički elementi formi (unos artikala, partnera, ...)

export const inputKlasa =
  "w-full rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export function Polje({
  label,
  obavezno,
  children,
}: {
  label: string;
  obavezno?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">
        {label}
        {obavezno && <span className="text-danger"> *</span>}
      </span>
      {children}
    </label>
  );
}

export function Odjeljak({ naslov, children }: { naslov: string; children: ReactNode }) {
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
  return <div className="mt-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{tekst}</div>;
}
