import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { apiGet } from "../../utils/api";
import { cijena, km, kol } from "../../utils/brojevi";
import { useOdlozeno } from "../../utils/useOdlozeno";
import { inputKlasa } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { imaZalihu, type Artikal } from "./obracun";

const MAX_REDOVA = 200;

/**
 * Detaljan izbor artikla: tabela sa barkodom, JM, PDV-om i cijenama.
 * artikli = već učitana lista (pretraga bez servera); null = pretraga na serveru.
 * Artikli koji su već na kalkulaciji su označeni.
 */
export function ArtikalIzborModal({
  artikli,
  jeVP,
  naKalkulaciji,
  oznakaVec = "na kalkulaciji",
  prikaziZalihu = false,
  ucitaj,
  onIzbor,
  onZatvori,
}: {
  artikli: Artikal[] | null;
  jeVP: boolean;
  naKalkulaciji: Set<number>;
  /** Tekst oznake za artikle koji su već izabrani (npr. "već uneseno") */
  oznakaVec?: string;
  /** Kolona "Zaliha" umjesto "Zadnja nabavna" (račun) */
  prikaziZalihu?: boolean;
  /** Pretraga na serveru kad lista nije učitana (podrazumijevano /api/artikli) */
  ucitaj?: (tekst: string) => Promise<Artikal[]>;
  onIzbor: (a: Artikal) => void;
  onZatvori: () => void;
}) {
  const [tekst, setTekst] = useState("");
  const [sServera, setSServera] = useState<Artikal[]>([]);
  const [ucitava, setUcitava] = useState(false);
  const [aktivni, setAktivni] = useState(0);
  const traziOdlozeno = useOdlozeno(tekst.trim(), 250);

  useEffect(() => {
    if (artikli) return;
    let otkazano = false;
    setUcitava(true);
    const p = new URLSearchParams({ aktivni: "1" });
    if (traziOdlozeno) p.set("pretraga", traziOdlozeno);
    (ucitaj
      ? ucitaj(traziOdlozeno)
      : apiGet<{ artikli: Artikal[] }>(`/api/artikli?${p}`).then((r) =>
          r.artikli.filter(imaZalihu),
        )
    )
      .then((lista) => !otkazano && setSServera(lista))
      .catch(() => !otkazano && setSServera([]))
      .finally(() => !otkazano && setUcitava(false));
    return () => {
      otkazano = true;
    };
    // ucitaj se namjerno ne prati – mijenja se na svakom renderu roditelja
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artikli, traziOdlozeno]);

  const lista = useMemo(() => {
    const t = tekst.trim().toLowerCase();
    if (!artikli) return sServera.slice(0, MAX_REDOVA);
    return (
      t
        ? artikli.filter((a) =>
            [a.sifra, a.naziv, a.barkod].some((x) => x?.toLowerCase().includes(t)),
          )
        : artikli
    ).slice(0, MAX_REDOVA);
  }, [artikli, sServera, tekst]);

  useEffect(() => setAktivni(0), [tekst]);

  const nazivProdajne = jeVP ? "VPC" : "MPC";

  return (
    <Modal naslov="Izbor artikla" onZatvori={onZatvori} sirina="max-w-5xl" ucitava={ucitava}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          className={`${inputKlasa} pl-9`}
          placeholder="Šifra, naziv ili barkod"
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

      <div className="mt-4 max-h-[60vh] overflow-y-auto rounded-lg border border-ink-line/60">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-brand-bg text-left text-xs uppercase text-ink-muted">
            <tr>
              <th className="px-3 py-2">Šifra</th>
              <th className="px-3 py-2">Naziv</th>
              <th className="px-3 py-2">Barkod</th>
              <th className="px-3 py-2">JM</th>
              <th className="px-3 py-2 text-right">PDV %</th>
              <th className="px-3 py-2 text-right">
                {prikaziZalihu ? "Zaliha" : "Zadnja nabavna"}
              </th>
              <th className="px-3 py-2 text-right">{nazivProdajne}</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((a, i) => {
              const vec = naKalkulaciji.has(a.id);
              return (
                <tr
                  key={a.id}
                  onClick={() => onIzbor(a)}
                  onMouseEnter={() => setAktivni(i)}
                  title={vec ? `Artikal je ${oznakaVec}` : undefined}
                  className={`cursor-pointer border-t border-ink-line/40 ${
                    i === aktivni ? "bg-brand/10" : ""
                  } ${vec ? "text-ink-muted" : "text-ink"}`}
                >
                  <td className="px-3 py-1.5 font-mono text-ink-muted">{a.sifra}</td>
                  <td className="px-3 py-1.5 font-medium">
                    {a.naziv}
                    {vec && (
                      <span className="ml-2 rounded bg-brand-bg px-1.5 py-0.5 text-xs font-normal">
                        {oznakaVec}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 font-mono">{a.barkod ?? ""}</td>
                  <td className="px-3 py-1.5">{a.jedinica_mjere}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{km(a.stopa_pdv)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {!prikaziZalihu ? (
                      cijena(a.nabavna_cijena)
                    ) : Number(a.vodi_zalihu) === 0 ? (
                      <span className="text-ink-muted">usluga</span>
                    ) : (
                      <span className={Number(a.zaliha ?? 0) > 0 ? "" : "text-danger"}>
                        {kol(a.zaliha ?? 0)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                    {cijena(jeVP ? a.veleprodajna_cijena : a.maloprodajna_cijena)}
                  </td>
                </tr>
              );
            })}
            {lista.length === 0 && !ucitava && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-muted">
                  Nema artikala za zadatu pretragu.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-muted">Klik na red ili Enter bira artikal.</p>
    </Modal>
  );
}
