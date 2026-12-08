import { useEffect, useRef, useState } from "react";
import { Calendar } from "lucide-react";
import { inputKlasa } from "./Forma";

// Polje za datum koje UVIJEK prikazuje dd.mm.yyyy (bez obzira na jezik
// preglednika). Vrijednost prema van je yyyy-mm-dd (kao u bazi), "" = prazno.
// Kuca se samo 8 cifara (npr. 07122026) – tačke se dodaju same.
// Dugme sa kalendarom otvara izbor datuma preglednika.

const uPrikaz = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [g, m, d] = iso.split("-");
  return `${d}.${m}.${g}`;
};

// "07.12.2026" -> "2026-12-07" ako je datum stvarno postojeći, inače null
const uIso = (tekst: string) => {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(tekst);
  if (!m) return null;
  const [, d, mj, g] = m;
  const datum = new Date(Number(g), Number(mj) - 1, Number(d));
  if (
    datum.getFullYear() !== Number(g) ||
    datum.getMonth() !== Number(mj) - 1 ||
    datum.getDate() !== Number(d)
  ) {
    return null;
  }
  return `${g}-${mj}-${d}`;
};

// Cifre -> dd.mm.yyyy dok se kuca
const formatiraj = (unos: string) => {
  const c = unos.replace(/\D/g, "").slice(0, 8);
  if (c.length <= 2) return c;
  if (c.length <= 4) return `${c.slice(0, 2)}.${c.slice(2)}`;
  return `${c.slice(0, 2)}.${c.slice(2, 4)}.${c.slice(4)}`;
};

export function DatumPolje({
  value,
  onChange,
  className = "",
  disabled,
}: {
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  const [tekst, setTekst] = useState(uPrikaz(value));
  const [neispravan, setNeispravan] = useState(false);
  const kalendar = useRef<HTMLInputElement>(null);

  // Promjena spolja (npr. valuta izračunata iz roka plaćanja)
  useEffect(() => {
    setTekst(uPrikaz(value));
    setNeispravan(false);
  }, [value]);

  const promjena = (unos: string) => {
    const t = formatiraj(unos);
    setTekst(t);
    if (t === "") {
      setNeispravan(false);
      onChange("");
      return;
    }
    const iso = t.length === 10 ? uIso(t) : null;
    if (iso) {
      setNeispravan(false);
      onChange(iso);
    }
  };

  // Nepotpun ili nepostojeći datum se označi crveno i vrati na zadnji ispravan
  const naIzlaz = () => {
    if (tekst !== "" && !uIso(tekst)) {
      setNeispravan(true);
      setTekst(uPrikaz(value));
    }
  };

  const otvoriKalendar = () => {
    const el = kalendar.current;
    if (!el) return;
    if (typeof el.showPicker === "function") el.showPicker();
    else el.focus();
  };

  return (
    <div className={`relative ${className}`}>
      <input
        className={`${inputKlasa} pr-9 tabular-nums ${
          neispravan ? "!border-danger focus:!ring-danger/20" : ""
        }`}
        inputMode="numeric"
        placeholder="dd.mm.gggg"
        disabled={disabled}
        value={tekst}
        onChange={(e) => promjena(e.target.value)}
        onBlur={naIzlaz}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={otvoriKalendar}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
        title="Izaberi iz kalendara"
      >
        <Calendar className="h-4 w-4" />
      </button>
      {/* Skriveno polje samo za kalendar preglednika */}
      <input
        ref={kalendar}
        type="date"
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />
    </div>
  );
}
