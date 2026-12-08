import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { apiGet } from "../../utils/api";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { inputKlasa } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { jeIno, type Partner } from "./obracun";

const NAZIV_TIPA: Record<string, string> = {
  kupac: "Kupac",
  dobavljac: "Dobavljač",
  kupac_dobavljac: "Kupac i dobavljač",
};

type FilterTipa = "svi" | "dobavljac" | "kupac";

const MAX_REDOVA = 200;

/**
 * Detaljan izbor partnera: tabela sa JIB-om, PDV brojem, mjestom i tipom.
 * Može se izabrati bilo koji partner (i onaj upisan kao kupac).
 * partneri = već učitana lista (pretraga bez servera); null = pretraga na serveru.
 */
export function PartnerIzborModal({
  naslov = "Izbor partnera",
  partneri,
  onIzbor,
  onZatvori,
}: {
  naslov?: string;
  partneri: Partner[] | null;
  onIzbor: (p: Partner) => void;
  onZatvori: () => void;
}) {
  const [tekst, setTekst] = useState("");
  const [tip, setTip] = useState<FilterTipa>("svi");
  const [sServera, setSServera] = useState<Partner[]>([]);
  const [ucitava, setUcitava] = useState(false);
  const [aktivni, setAktivni] = useState(0);
  const traziOdlozeno = useOdlozeno(tekst.trim(), 250);

  // Bez učitane liste – pretraga na serveru
  useEffect(() => {
    if (partneri) return;
    let otkazano = false;
    setUcitava(true);
    const p = new URLSearchParams({ aktivni: "1" });
    if (traziOdlozeno) p.set("pretraga", traziOdlozeno);
    apiGet<{ partneri: Partner[] }>(`/api/partneri?${p}`)
      .then((r) => !otkazano && setSServera(r.partneri))
      .catch(() => !otkazano && setSServera([]))
      .finally(() => !otkazano && setUcitava(false));
    return () => {
      otkazano = true;
    };
  }, [partneri, traziOdlozeno]);

  const lista = useMemo(() => {
    const t = tekst.trim().toLowerCase();
    const izvor = partneri ?? sServera;
    return izvor
      .filter(
        (p) =>
          !partneri ||
          !t ||
          [p.sifra, p.naziv, p.jib, p.pdv_broj, p.mjesto].some((x) =>
            x?.toLowerCase().includes(t),
          ),
      )
      .filter(
        (p) =>
          tip === "svi" ||
          !p.tip ||
          p.tip === tip ||
          p.tip === "kupac_dobavljac",
      )
      .slice(0, MAX_REDOVA);
  }, [partneri, sServera, tekst, tip]);

  useEffect(() => setAktivni(0), [tekst, tip]);

  const TIPOVI: { value: FilterTipa; label: string }[] = [
    { value: "svi", label: "Svi" },
    { value: "dobavljac", label: "Dobavljači" },
    { value: "kupac", label: "Kupci" },
  ];

  return (
    <Modal naslov={naslov} onZatvori={onZatvori} sirina="max-w-5xl" ucitava={ucitava}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            className={`${inputKlasa} pl-9`}
            placeholder="Šifra, naziv, JIB, PDV broj ili mjesto"
            value={tekst}
            autoFocus
            onChange={(e) => setTekst(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAktivni((a) => Math.min(a + 1, lista.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAktivni((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (lista[aktivni]) onIzbor(lista[aktivni]);
              }
            }}
          />
        </div>
        <div className="flex overflow-hidden rounded-lg border border-ink-line text-sm">
          {TIPOVI.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTip(t.value)}
              className={`px-3 py-2 ${
                tip === t.value ? "bg-brand text-white" : "bg-white text-ink hover:bg-brand-bg"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 max-h-[60vh] overflow-y-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-brand-bg text-left text-xs uppercase text-ink-muted">
            <tr>
              <th className="px-3 py-2">Šifra</th>
              <th className="px-3 py-2">Naziv</th>
              <th className="px-3 py-2">JIB</th>
              <th className="px-3 py-2">PDV broj</th>
              <th className="px-3 py-2">Mjesto</th>
              <th className="px-3 py-2">Tip</th>
              <th className="px-3 py-2 text-center">PDV</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p, i) => (
              <tr
                key={p.id}
                onClick={() => onIzbor(p)}
                onMouseEnter={() => setAktivni(i)}
                className={`cursor-pointer border-t border-ink-line/40 ${
                  i === aktivni ? "bg-brand/10" : ""
                }`}
              >
                <td className="px-3 py-1.5 font-mono text-ink-muted">{p.sifra}</td>
                <td className="px-3 py-1.5 font-medium text-ink">{p.naziv}</td>
                <td className="px-3 py-1.5 font-mono">{p.jib ?? ""}</td>
                <td className="px-3 py-1.5 font-mono">{p.pdv_broj ?? ""}</td>
                <td className="px-3 py-1.5">
                  {[p.postanski_broj, p.mjesto].filter(Boolean).join(" ")}
                  {jeIno(p) && <span className="ml-1 text-xs text-ink-muted">(ino)</span>}
                </td>
                <td className="px-3 py-1.5 text-ink-muted">{p.tip ? NAZIV_TIPA[p.tip] : ""}</td>
                <td className="px-3 py-1.5 text-center">
                  {Number(p.pdv_obveznik) === 1 ? (
                    <span className="rounded bg-ok/10 px-1.5 py-0.5 text-xs font-medium text-ok">
                      Da
                    </span>
                  ) : (
                    <span className="rounded bg-brand-bg px-1.5 py-0.5 text-xs text-ink-muted">
                      Ne
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {lista.length === 0 && !ucitava && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-muted">
                  Nema partnera za zadatu pretragu.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Klik na red ili Enter bira partnera. Može se izabrati i partner upisan kao kupac.
      </p>
    </Modal>
  );
}
