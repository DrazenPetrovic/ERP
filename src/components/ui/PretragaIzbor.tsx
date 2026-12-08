import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { inputKlasa } from "./Forma";

// Polje za pretragu sa padajućom listom (partneri, artikli, ...).
// lokalno(tekst) pretražuje već učitane podatke (odmah, bez spinera) i vraća
// null dok podaci nisu učitani – tada se koristi ucitaj(tekst) sa servera.
// Dok traje pretraga na serveru javlja se onUcitavanje(true) – roditelj
// prikazuje mali spiner iza labele polja (Polje ucitava={...}).
// Izbor se javlja preko onIzbor.
export function PretragaIzbor<T extends { id: number }>({
  izabrano,
  oznaka,
  ucitaj,
  lokalno,
  prikaz,
  onIzbor,
  placeholder,
  autoFocus,
  inputRef,
  onUcitavanje,
}: {
  izabrano: T | null;
  oznaka: (t: T) => string;
  ucitaj: (tekst: string) => Promise<T[]>;
  lokalno?: (tekst: string) => T[] | null;
  prikaz: (t: T) => ReactNode;
  onIzbor: (t: T | null) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: RefObject<HTMLInputElement>;
  onUcitavanje?: (ucitava: boolean) => void;
}) {
  const [tekst, setTekst] = useState("");
  const [lista, setLista] = useState<T[]>([]);
  const [otvoreno, setOtvoreno] = useState(false);
  const [aktivni, setAktivni] = useState(0);
  const [ucitavanje, setUcitavanje] = useState(false);
  const okvir = useRef<HTMLDivElement>(null);
  // Kad lokalni podaci stignu dok je lista otvorena – odmah se prebacuje na njih
  const lokalnoSpremno = lokalno ? lokalno("") !== null : false;

  // Lokalni podaci: odmah na svaki otkucaj. Server: otvaranje liste odmah,
  // kucanje 250 ms nakon zadnjeg otkucaja.
  const trazi = tekst.trim();
  const traziOdlozeno = useOdlozeno(trazi, 250);

  useEffect(() => {
    if (!otvoreno) return;
    const odmah = lokalno?.(trazi) ?? null;
    if (odmah) {
      setLista(odmah);
      setAktivni(0);
      setUcitavanje(false);
    }
    // ucitaj/lokalno se namjerno ne prate – mijenjaju se na svakom renderu roditelja
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trazi, otvoreno, lokalnoSpremno]);

  useEffect(() => {
    if (!otvoreno || lokalnoSpremno) {
      setUcitavanje(false); // npr. izbor napravljen dok je pretraga još trajala
      return;
    }
    let otkazano = false;
    setUcitavanje(true);
    ucitaj(traziOdlozeno)
      .then((r) => {
        if (otkazano) return;
        setLista(r);
        setAktivni(0);
      })
      .catch(() => !otkazano && setLista([]))
      .finally(() => !otkazano && setUcitavanje(false));
    return () => {
      otkazano = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traziOdlozeno, otvoreno, lokalnoSpremno]);

  useEffect(() => {
    onUcitavanje?.(ucitavanje);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ucitavanje]);

  // Klik van polja zatvara listu
  useEffect(() => {
    const klik = (e: MouseEvent) => {
      if (okvir.current && !okvir.current.contains(e.target as Node)) setOtvoreno(false);
    };
    document.addEventListener("mousedown", klik);
    return () => document.removeEventListener("mousedown", klik);
  }, []);

  const izaberi = (t: T) => {
    onIzbor(t);
    setTekst("");
    setOtvoreno(false);
  };

  if (izabrano) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-brand/40 bg-brand/5 px-3 py-2 text-sm text-ink">
        <span className="flex-1 truncate">{oznaka(izabrano)}</span>
        <button
          type="button"
          onClick={() => onIzbor(null)}
          className="rounded p-0.5 text-ink-muted hover:bg-white hover:text-danger"
          title="Poništi izbor"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div ref={okvir} className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input
        ref={inputRef}
        className={`${inputKlasa} pl-9`}
        placeholder={placeholder}
        value={tekst}
        autoFocus={autoFocus}
        onFocus={() => setOtvoreno(true)}
        onChange={(e) => {
          setTekst(e.target.value);
          setOtvoreno(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAktivni((a) => Math.min(a + 1, lista.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAktivni((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (otvoreno && lista[aktivni]) izaberi(lista[aktivni]);
          } else if (e.key === "Escape") {
            setOtvoreno(false);
          }
        }}
      />
      {otvoreno && lista.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-ink-line bg-white py-1 shadow-lg">
          {lista.map((t, i) => (
            <li
              key={t.id}
              onMouseDown={(e) => {
                e.preventDefault();
                izaberi(t);
              }}
              onMouseEnter={() => setAktivni(i)}
              className={`cursor-pointer px-3 py-2 text-sm ${
                i === aktivni ? "bg-brand-bg" : ""
              }`}
            >
              {prikaz(t)}
            </li>
          ))}
        </ul>
      )}
      {otvoreno && !ucitavanje && lista.length === 0 && tekst.trim() && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink-muted shadow-lg">
          Nema rezultata.
        </div>
      )}
    </div>
  );
}
