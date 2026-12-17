import type { ReactNode } from "react";

// Zajednički dijelovi kartica (kartica artikla, kartica partnera)

/** Godine za izbor: sljedeća, tekuća i tri prethodne */
export const godineKartice = () => {
  const g = new Date().getFullYear();
  return [g + 1, g, g - 1, g - 2, g - 3];
};

/** Mala stavka rekapitulacije (broj dokumenata) */
export function RekapStavka({
  ikona,
  broj,
  naziv,
  boja,
}: {
  ikona: ReactNode;
  broj: number;
  naziv: string;
  boja: string;
}) {
  return (
    <div className={`flex min-w-[110px] flex-1 items-center gap-2 rounded-xl px-3 py-1.5 ${boja}`}>
      {ikona}
      <div className="leading-tight">
        <div className="text-sm font-bold text-ink">{broj}</div>
        <div className="whitespace-nowrap text-[10px] text-ink-muted">{naziv}</div>
      </div>
    </div>
  );
}

/** Pločica sa jednom vrijednošću u bočnoj koloni */
export function Plocica({
  ikona,
  vrijednost,
  naziv,
  boja,
  prazno,
  bojaVrijednosti,
}: {
  ikona: ReactNode;
  vrijednost: string;
  naziv: string;
  boja: string;
  prazno?: boolean;
  bojaVrijednosti?: string;
}) {
  return (
    <div
      className={`flex min-h-[60px] items-center gap-3 rounded-2xl px-4 py-3 shadow-sm ${
        prazno ? "border-2 border-danger/30 bg-brand-bg" : "border border-ink-line/60 bg-white"
      }`}
    >
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${boja}`}>
        {ikona}
      </div>
      <div className="min-w-0">
        <div
          className={`whitespace-nowrap text-lg font-bold leading-tight tabular-nums ${
            prazno ? "text-ink-muted" : (bojaVrijednosti ?? "text-ink")
          }`}
        >
          {vrijednost}
        </div>
        <div className="truncate text-xs text-ink-muted">{naziv}</div>
      </div>
    </div>
  );
}

/** Tamni naslov bočne kolone */
export function NaslovKolone({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl bg-brand-dark px-3 py-2 text-center text-xs font-bold uppercase tracking-wide text-white">
      {children}
    </div>
  );
}
