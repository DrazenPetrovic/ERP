import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { MENI, type StranicaKey } from "../config/meni";

interface MeniProps {
  aktivna: StranicaKey;
  onIzbor: (key: StranicaKey) => void;
}

export function Meni({ aktivna, onIzbor }: MeniProps) {
  // Na početku je otvorena grupa u kojoj je aktivna stranica
  const [otvorene, setOtvorene] = useState<Set<string>>(
    () =>
      new Set(
        MENI.filter((s) => s.podmeni?.some((p) => p.key === aktivna)).map((s) => s.naziv),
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

  return (
    <nav className="flex flex-col gap-1 p-3">
      {MENI.map((stavka) => {
        const Ikona = stavka.ikona;

        if (!stavka.podmeni) {
          return (
            <button
              key={stavka.naziv}
              onClick={() => stavka.key && onIzbor(stavka.key)}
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
                  <button
                    key={p.key}
                    onClick={() => onIzbor(p.key)}
                    className={stavkaKlasa(p.key === aktivna)}
                  >
                    {p.naziv}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
