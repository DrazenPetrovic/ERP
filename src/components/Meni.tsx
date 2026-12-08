import { useState, type MouseEvent } from "react";
import { ChevronDown, SquarePlus } from "lucide-react";
import type { StavkaMenija, StranicaKey } from "../config/meni";

interface MeniProps {
  stavke: StavkaMenija[];
  aktivna: StranicaKey;
  /** noviTab = otvori u novom tabu (Ctrl+klik, srednji klik ili ikona +) */
  onIzbor: (key: StranicaKey, noviTab: boolean) => void;
}

export function Meni({ stavke, aktivna, onIzbor }: MeniProps) {
  // Na početku je otvorena grupa u kojoj je aktivna stranica
  const [otvorene, setOtvorene] = useState<Set<string>>(
    () =>
      new Set(
        stavke.filter((s) => s.podmeni?.some((p) => p.key === aktivna)).map((s) => s.naziv),
      ),
  );

  const prebaci = (naziv: string) =>
    setOtvorene((prev) => {
      const next = new Set(prev);
      if (next.has(naziv)) next.delete(naziv);
      else next.add(naziv);
      return next;
    });

  const stavkaKlasa = (aktivno: boolean) =>
    `flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
      aktivno ? "bg-brand text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
    }`;

  const klik = (key: StranicaKey) => (e: MouseEvent) => onIzbor(key, e.ctrlKey || e.metaKey);
  // Srednji klik (točkić miša) = novi tab, kao u pregledniku
  const srednjiKlik = (key: StranicaKey) => (e: MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault();
      onIzbor(key, true);
    }
  };

  return (
    <nav className="flex flex-col gap-1 p-3">
      {stavke.map((stavka) => {
        const Ikona = stavka.ikona;

        if (!stavka.podmeni) {
          return (
            <button
              key={stavka.naziv}
              onClick={(e) => stavka.key && klik(stavka.key)(e)}
              onAuxClick={(e) => stavka.key && srednjiKlik(stavka.key)(e)}
              className={stavkaKlasa(stavka.key === aktivna)}
            >
              <Ikona className="h-4 w-4" />
              {stavka.naziv}
            </button>
          );
        }

        const otvorena = otvorene.has(stavka.naziv);
        return (
          <div key={stavka.naziv}>
            <button onClick={() => prebaci(stavka.naziv)} className={stavkaKlasa(false)}>
              <Ikona className="h-4 w-4" />
              <span className="flex-1">{stavka.naziv}</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${otvorena ? "rotate-180" : ""}`}
              />
            </button>
            {otvorena && (
              <div className="ml-7 mt-1 flex flex-col gap-1 border-l border-white/15 pl-2">
                {stavka.podmeni.map((p) => (
                  <div key={p.key} className="group relative">
                    <button
                      onClick={klik(p.key)}
                      onAuxClick={srednjiKlik(p.key)}
                      className={`${stavkaKlasa(p.key === aktivna)} pr-8`}
                    >
                      {p.naziv}
                    </button>
                    <button
                      onClick={() => onIzbor(p.key, true)}
                      title="Otvori u novom tabu"
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-white/60 opacity-0 transition-opacity hover:bg-white/15 hover:text-white group-hover:opacity-100"
                    >
                      <SquarePlus className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
