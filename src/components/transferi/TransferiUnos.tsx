import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  PackageSearch,
  Pencil,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import { cijena, danas, decimala, km, kol, round, uBroj, zaServer } from "../../utils/brojevi";
import { DatumPolje } from "../ui/DatumPolje";
import { inputKlasa, Odjeljak, Polje, PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import { ArtikalIzborModal } from "../kalkulacije/ArtikalIzborModal";
import type { Artikal, Magacin } from "../kalkulacije/obracun";

/** Artikal iz procedure transferi_artikli */
interface ArtikalTransfera extends Artikal {
  zaliha: string; // stanje u VP magacinu
  mp_zaliha: string; // stanje u MP magacinu
  nova_mpc: string; // VPC + PDV, 2 decimale
  treba_nivelacija: number; // 1 = u MP ima robe po drugoj MPC
}

interface StavkaTransfera {
  kljuc: number;
  artikal: ArtikalTransfera;
  kolicina: string;
}

type VrstaNivelacije = "VP" | "MP";

let sljedeciKljuc = 1;
const MAX_U_LISTI = 30;
const TH = "px-2 py-2";
const TD = "px-2 py-1.5";

const prviPoSifri = (m: Magacin[], vrsta: Magacin["vrsta"]) =>
  m.filter((x) => x.vrsta === vrsta).sort((a, b) => a.sifra.localeCompare(b.sifra))[0] ?? null;

const n = (v: string | number | null | undefined) => {
  const x = typeof v === "number" ? v : uBroj(String(v ?? ""));
  return Number.isFinite(x) ? x : 0;
};

/** Nova VPC kad se nivelacija radi u VP magacinu (isto kao procedura) */
const vpcIzMpc = (a: ArtikalTransfera) =>
  round(n(a.maloprodajna_cijena) / (1 + n(a.stopa_pdv) / 100), 4);

/**
 * Transfer robe iz veleprodajnog u maloprodajni magacin (za sada samo
 * ovaj smjer). Magacini se ne biraju, MPC se ne unosi: MPC = VPC + PDV.
 * Ako u MP magacinu već ima artikla po drugoj MPC, prvo se radi
 * nivelacija – operater bira da li u VP ili u MP magacinu.
 */
export function TransferiUnos() {
  const [vp, setVp] = useState<Magacin | null>(null);
  const [mp, setMp] = useState<Magacin | null>(null);
  const [magaciniUcitani, setMagaciniUcitani] = useState(false);
  const [artikli, setArtikli] = useState<ArtikalTransfera[] | null>(null);
  const [artikliUcitavanje, setArtikliUcitavanje] = useState(false);
  const [artikalPretraga, setArtikalPretraga] = useState(false);
  const [osvjezi, setOsvjezi] = useState(0);

  const [datumTransfera, setDatumTransfera] = useState(danas());
  const [napomena, setNapomena] = useState("");
  const [stavke, setStavke] = useState<StavkaTransfera[]>([]);
  const [artikal, setArtikal] = useState<ArtikalTransfera | null>(null);
  const [kolicina, setKolicina] = useState("");
  const [izmjenaKljuc, setIzmjenaKljuc] = useState<number | null>(null);
  const [greskaStavke, setGreskaStavke] = useState("");
  const [izborArtikla, setIzborArtikla] = useState(false);
  const kolicinaRef = useRef<HTMLInputElement | null>(null);

  const [nivelacija, setNivelacija] = useState<VrstaNivelacije | null>(null);
  const [nivelacijaRadi, setNivelacijaRadi] = useState(false);

  const [potvrda, setPotvrda] = useState(false);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");

  useEffect(() => {
    let otkazano = false;
    apiGet<{ magacini: Magacin[] }>("/api/magacini")
      .then((r) => {
        if (otkazano) return;
        setVp(prviPoSifri(r.magacini, "veleprodaja"));
        setMp(prviPoSifri(r.magacini, "maloprodaja"));
      })
      .catch((e: Error) => !otkazano && setGreska(e.message))
      .finally(() => !otkazano && setMagaciniUcitani(true));
    return () => {
      otkazano = true;
    };
  }, []);

  const urlArtikala = useCallback(
    (tekst?: string) => {
      const p = new URLSearchParams({
        vpMagacinId: String(vp?.id ?? ""),
        mpMagacinId: String(mp?.id ?? ""),
      });
      if (tekst) p.set("pretraga", tekst);
      return `/api/transferi/artikli?${p}`;
    },
    [vp, mp],
  );

  // Svi artikli sa zalihom (ako ih nije previše – inače pretraga na serveru)
  useEffect(() => {
    if (!vp || !mp) return;
    let otkazano = false;
    setArtikliUcitavanje(true);
    apiGet<{ artikli: ArtikalTransfera[]; imaJos: boolean }>(urlArtikala())
      .then((r) => !otkazano && setArtikli(r.imaJos ? null : r.artikli))
      .catch(() => !otkazano && setArtikli(null))
      .finally(() => !otkazano && setArtikliUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [vp, mp, urlArtikala, osvjezi]);

  const ucitajArtikle = useCallback(
    (tekst: string) =>
      apiGet<{ artikli: ArtikalTransfera[] }>(urlArtikala(tekst)).then((r) =>
        r.artikli.slice(0, MAX_U_LISTI),
      ),
    [urlArtikala],
  );

  /** Svjež podatak o jednom artiklu (poslije nivelacije) */
  const osvjeziArtikal = async (a: ArtikalTransfera) => {
    const lista = await apiGet<{ artikli: ArtikalTransfera[] }>(urlArtikala(a.sifra));
    return lista.artikli.find((x) => x.id === a.id) ?? null;
  };

  const redovi = useMemo(
    () =>
      stavke.map((s) => {
        const k = n(s.kolicina);
        const vpc = n(s.artikal.veleprodajna_cijena);
        const mpc = n(s.artikal.nova_mpc);
        return {
          s,
          k,
          vpc,
          mpc,
          vpStanje: n(s.artikal.zaliha),
          mpStanje: n(s.artikal.mp_zaliha),
          vpVrijednost: round(k * vpc, 2),
          mpVrijednost: round(k * mpc, 2),
        };
      }),
    [stavke],
  );
  const zbirVP = round(redovi.reduce((z, r) => z + r.vpVrijednost, 0), 2);
  const zbirMP = round(redovi.reduce((z, r) => z + r.mpVrijednost, 0), 2);

  // ── Stavke ───────────────────────────────────────────────────────────
  const izaberiArtikal = (a: ArtikalTransfera | null) => {
    setArtikal(a);
    setGreskaStavke("");
    if (!a) return;
    if (stavke.some((s) => s.artikal.id === a.id && s.kljuc !== izmjenaKljuc)) {
      setGreskaStavke(`Artikal "${a.naziv}" je već na transferu – izmijenite tu stavku.`);
      setArtikal(null);
      return;
    }
    setTimeout(() => kolicinaRef.current?.focus(), 0);
  };

  const ocistiUnos = () => {
    setArtikal(null);
    setKolicina("");
    setIzmjenaKljuc(null);
    setGreskaStavke("");
  };

  const dodajStavku = () => {
    setGreskaStavke("");
    if (!artikal) return setGreskaStavke("Izaberite artikal.");
    if (Number(artikal.treba_nivelacija) === 1) {
      return setGreskaStavke("Prvo uradite nivelaciju cijene za ovaj artikal.");
    }
    if (!(n(artikal.veleprodajna_cijena) > 0)) {
      return setGreskaStavke("Artikal nema VPC – MPC se ne može izračunati.");
    }
    const k = uBroj(kolicina);
    if (!(k > 0)) return setGreskaStavke("Količina mora biti veća od 0.");
    if (decimala(kolicina) > 3) return setGreskaStavke("Količina – najviše 3 decimale.");
    if (k > n(artikal.zaliha)) {
      return setGreskaStavke(
        `U VP magacinu je samo ${kol(artikal.zaliha)} ${artikal.jedinica_mjere}.`,
      );
    }

    const nova: StavkaTransfera = { kljuc: izmjenaKljuc ?? sljedeciKljuc++, artikal, kolicina };
    setStavke((prev) =>
      izmjenaKljuc ? prev.map((s) => (s.kljuc === izmjenaKljuc ? nova : s)) : [...prev, nova],
    );
    ocistiUnos();
  };

  const naEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    dodajStavku();
  };

  // ── Nivelacija ───────────────────────────────────────────────────────
  const uradiNivelaciju = async () => {
    if (!artikal || !nivelacija || !vp || !mp) return;
    setNivelacijaRadi(true);
    setGreskaStavke("");
    try {
      const r = await apiPost<{ nivelacija: { broj: number; godina: number } }>(
        "/api/nivelacije",
        {
          vrsta: nivelacija,
          vpMagacinId: vp.id,
          mpMagacinId: mp.id,
          datum: datumTransfera,
          napomena: "Nivelacija prije transfera VP → MP",
          artikli: [artikal.id],
        },
      );
      const svjez = await osvjeziArtikal(artikal);
      setArtikal(svjez);
      if (svjez) {
        setStavke((prev) =>
          prev.map((s) => (s.artikal.id === svjez.id ? { ...s, artikal: svjez } : s)),
        );
      }
      setUspjeh(
        `Nivelacija ${nivelacija} ${r.nivelacija.broj}/${r.nivelacija.godina} je urađena – artikal se sada može prebaciti.`,
      );
      setNivelacija(null);
      setOsvjezi((x) => x + 1);
      setTimeout(() => kolicinaRef.current?.focus(), 0);
    } catch (err) {
      setNivelacija(null);
      setGreskaStavke((err as Error).message);
    } finally {
      setNivelacijaRadi(false);
    }
  };

  // ── Zaključenje ──────────────────────────────────────────────────────
  const ponistiSve = () => {
    setDatumTransfera(danas());
    setNapomena("");
    setStavke([]);
    ocistiUnos();
    setGreska("");
  };

  const pokreniZakljucenje = () => {
    setUspjeh("");
    const g =
      (!vp && "Nema aktivnog veleprodajnog magacina.") ||
      (!mp && "Nema aktivnog maloprodajnog magacina.") ||
      (!datumTransfera && "Unesite datum transfera.") ||
      (stavke.length === 0 && "Transfer nema stavki.") ||
      (artikal && "Stavka u unosu nije dodata – dodajte je ili poništite unos.") ||
      "";
    setGreska(g);
    if (!g) setPotvrda(true);
  };

  const zakljuci = async () => {
    setCuvanje(true);
    setGreska("");
    try {
      const r = await apiPost<{ transfer: { id: number; broj: number; godina: number } }>(
        "/api/transferi",
        {
          izMagacinId: vp!.id,
          uMagacinId: mp!.id,
          datum: datumTransfera,
          napomena: napomena.trim() || null,
          stavke: stavke.map((s) => ({
            artikalId: s.artikal.id,
            kolicina: zaServer(s.kolicina),
          })),
        },
      );
      setPotvrda(false);
      ponistiSve();
      setUspjeh(`Transfer ${r.transfer.broj}/${r.transfer.godina} je zaključen.`);
      setOsvjezi((x) => x + 1);
    } catch (err) {
      setPotvrda(false);
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  const prikazMagacina = (m: Magacin | null) => (m ? `${m.sifra} – ${m.naziv}` : "–");
  const trebaNivelacija = artikal !== null && Number(artikal.treba_nivelacija) === 1;

  return (
    <div className="space-y-5">
      <div className="-mt-[22px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-dark">Transfer VP → MP</h1>
          <p className="text-sm text-ink-muted">
            Roba prelazi u maloprodaju po nabavnoj cijeni. MPC = VPC + PDV (2 decimale).
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="w-56">
            <Polje label="Iz magacina" ucitava={!magaciniUcitani}>
              <div className={`${inputKlasa} cursor-default bg-brand-bg`}>{prikazMagacina(vp)}</div>
            </Polje>
          </div>
          <ArrowRight className="mb-2.5 h-5 w-5 text-brand" />
          <div className="w-56">
            <Polje label="U magacin">
              <div className={`${inputKlasa} cursor-default bg-brand-bg`}>{prikazMagacina(mp)}</div>
            </Polje>
          </div>
          <div className="w-40">
            <Polje label="Datum" obavezno>
              <DatumPolje value={datumTransfera} onChange={setDatumTransfera} />
            </Polje>
          </div>
        </div>
      </div>

      <PorukaUspjeh tekst={uspjeh} />
      {magaciniUcitani && (!vp || !mp) && (
        <PorukaGreska tekst="Za transfer su potrebni aktivan veleprodajni i maloprodajni magacin." />
      )}

      <section className="rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
        <Odjeljak naslov={izmjenaKljuc ? "Izmjena stavke" : "Stavke"}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[340px] flex-1">
              <Polje label="Artikal" ucitava={artikliUcitavanje || artikalPretraga}>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <PretragaIzbor<ArtikalTransfera>
                      onUcitavanje={setArtikalPretraga}
                      izabrano={artikal}
                      oznaka={(a) => `${a.sifra} – ${a.naziv} (${a.jedinica_mjere})`}
                      ucitaj={ucitajArtikle}
                      lokalno={(t) => {
                        if (!artikli) return null;
                        const x = t.toLowerCase();
                        return (
                          x
                            ? artikli.filter((a) =>
                                [a.sifra, a.naziv, a.barkod].some((v) =>
                                  v?.toLowerCase().includes(x),
                                ),
                              )
                            : artikli
                        ).slice(0, MAX_U_LISTI);
                      }}
                      prikaz={(a) => (
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate">
                            <span className="font-mono text-ink-muted">{a.sifra}</span> {a.naziv}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 text-xs">
                            <ZnakStanja oznaka="VP" vrijednost={a.zaliha} jm={a.jedinica_mjere} />
                            <ZnakStanja oznaka="MP" vrijednost={a.mp_zaliha} jm={a.jedinica_mjere} />
                            {Number(a.treba_nivelacija) === 1 && (
                              <span
                                className="rounded bg-danger/10 px-1.5 py-0.5 font-medium text-danger"
                                title="MPC u MP magacinu se razlikuje od VPC + PDV"
                              >
                                nivelacija
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                      onIzbor={izaberiArtikal}
                      placeholder="Pretraga po šifri, nazivu ili barkodu"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIzborArtikla(true)}
                    disabled={!vp || !mp}
                    title="Detaljan izbor artikla"
                    className="shrink-0 rounded-lg border border-ink-line px-2.5 text-ink-muted hover:bg-brand-bg hover:text-brand disabled:opacity-50"
                  >
                    <PackageSearch className="h-4 w-4" />
                  </button>
                </div>
              </Polje>
            </div>
            <Polje label="Količina">
              <input
                ref={kolicinaRef}
                className={`${inputKlasa} w-[110px] text-right`}
                inputMode="decimal"
                disabled={!artikal || trebaNivelacija}
                value={kolicina}
                onChange={(e) => setKolicina(e.target.value)}
                onKeyDown={naEnter}
              />
            </Polje>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={dodajStavku}
                disabled={!artikal || trebaNivelacija}
                className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> {izmjenaKljuc ? "Sačuvaj" : "Dodaj"}
              </button>
              {(artikal || izmjenaKljuc) && (
                <button
                  type="button"
                  onClick={ocistiUnos}
                  className="rounded-lg border border-ink-line px-3 py-2 text-sm text-ink hover:bg-brand-bg"
                  title="Poništi unos stavke"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {artikal && (
            <StanjeArtikla a={artikal} kolicina={n(kolicina)} onNivelacija={setNivelacija} />
          )}
          <PorukaGreska tekst={greskaStavke} />

          <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-brand-dark text-left text-xs uppercase tracking-wide text-white">
                <tr>
                  <th className={TH}>Rb</th>
                  <th className={TH}>Artikal</th>
                  <th className={TH}>JM</th>
                  <th className={`${TH} text-right`}>Količina</th>
                  <th className={`${TH} text-right`} title="Stanje u VP magacinu: sada → poslije transfera">
                    Stanje VP
                  </th>
                  <th className={`${TH} text-right`} title="Stanje u MP magacinu: sada → poslije transfera">
                    Stanje MP
                  </th>
                  <th className={`${TH} text-right`}>VPC</th>
                  <th className={`${TH} text-right`}>PDV %</th>
                  <th className={`${TH} text-right`}>MPC</th>
                  <th className={`${TH} text-right`}>VP vrij.</th>
                  <th className={`${TH} text-right`}>MP vrij.</th>
                  <th className={TH} />
                </tr>
              </thead>
              <tbody>
                {redovi.map((r, i) => (
                  <tr
                    key={r.s.kljuc}
                    className={`border-t border-ink-line text-ink ${
                      r.s.kljuc === izmjenaKljuc
                        ? "bg-brand/15 outline outline-2 -outline-offset-2 outline-brand"
                        : `${i % 2 ? "bg-brand-bg" : "bg-white"} hover:bg-brand/10`
                    }`}
                  >
                    <td className={`${TD} text-ink-muted`}>{i + 1}</td>
                    <td className={`${TD} font-semibold`}>
                      <span className="font-mono font-normal text-ink-muted">{r.s.artikal.sifra}</span>{" "}
                      {r.s.artikal.naziv}
                    </td>
                    <td className={TD}>{r.s.artikal.jedinica_mjere}</td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>{kol(r.k)}</td>
                    <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                      <span className="text-ink-muted">{kol(r.vpStanje)} → </span>
                      <span className="font-semibold text-brand">{kol(r.vpStanje - r.k)}</span>
                    </td>
                    <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>
                      <span className="text-ink-muted">{kol(r.mpStanje)} → </span>
                      <span className="font-semibold text-brand-dark">{kol(r.mpStanje + r.k)}</span>
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(r.vpc)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(r.s.artikal.stopa_pdv)}</td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>{km(r.mpc)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(r.vpVrijednost)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(r.mpVrijednost)}</td>
                    <td className={`${TD} whitespace-nowrap text-right`}>
                      <button
                        type="button"
                        onClick={() => {
                          setIzmjenaKljuc(r.s.kljuc);
                          setArtikal(r.s.artikal);
                          setKolicina(r.s.kolicina);
                          setTimeout(() => kolicinaRef.current?.focus(), 0);
                        }}
                        className="rounded p-1.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                        title="Izmijeni"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStavke((prev) => prev.filter((x) => x.kljuc !== r.s.kljuc));
                          if (izmjenaKljuc === r.s.kljuc) ocistiUnos();
                        }}
                        className="rounded p-1.5 text-ink-muted hover:bg-danger/10 hover:text-danger"
                        title="Ukloni"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {stavke.length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-3 py-6 text-center text-ink-muted">
                      Još nema stavki. Izaberite artikal i količinu.
                    </td>
                  </tr>
                )}
              </tbody>
              {stavke.length > 0 && (
                <tfoot className="border-t border-ink-line bg-brand-bg/60 font-semibold">
                  <tr>
                    <td colSpan={9} className="px-2 py-2 text-right text-ink-muted">
                      Ukupno
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{km(zbirVP)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{km(zbirMP)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Odjeljak>
      </section>

      <section className="rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
        <Polje label="Napomena">
          <textarea
            className={inputKlasa}
            rows={2}
            maxLength={500}
            value={napomena}
            onChange={(e) => setNapomena(e.target.value)}
          />
        </Polje>
      </section>

      <PorukaGreska tekst={greska} />

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={ponistiSve}
          className="flex items-center gap-2 rounded-lg border border-ink-line bg-white px-4 py-2 text-sm text-ink hover:bg-brand-bg"
        >
          <X className="h-4 w-4" /> Poništi sve
        </button>
        <button
          type="button"
          onClick={pokreniZakljucenje}
          disabled={cuvanje}
          className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
        >
          <CheckCircle2 className="h-4 w-4" /> Zaključi transfer
        </button>
      </div>

      {izborArtikla && (
        <ArtikalIzborModal
          artikli={artikli}
          jeVP={false}
          prikaziZalihu
          ucitaj={ucitajArtikle}
          naKalkulaciji={
            new Set(stavke.filter((s) => s.kljuc !== izmjenaKljuc).map((s) => s.artikal.id))
          }
          oznakaVec="na transferu"
          onIzbor={(a) => {
            setIzborArtikla(false);
            izaberiArtikal(a as ArtikalTransfera);
          }}
          onZatvori={() => setIzborArtikla(false)}
        />
      )}

      {nivelacija && artikal && (
        <Modal
          naslov={`Nivelacija u ${nivelacija} magacinu`}
          onZatvori={() => !nivelacijaRadi && setNivelacija(null)}
          sirina="max-w-md"
        >
          <p className="text-sm text-ink">
            <b>{artikal.naziv}</b>
          </p>
          <dl className="mt-3 space-y-1 text-sm">
            {nivelacija === "MP" ? (
              <>
                <Red naziv="Magacin" v={mp?.naziv ?? ""} />
                <Red
                  naziv="MPC"
                  v={`${km(artikal.maloprodajna_cijena)} → ${km(artikal.nova_mpc)}`}
                  jako
                />
                <Red naziv="Na stanju" v={`${kol(artikal.mp_zaliha)} ${artikal.jedinica_mjere}`} />
                <Red
                  naziv="Razlika (sa PDV)"
                  v={km(n(artikal.mp_zaliha) * (n(artikal.nova_mpc) - n(artikal.maloprodajna_cijena)))}
                />
              </>
            ) : (
              <>
                <Red naziv="Magacin" v={vp?.naziv ?? ""} />
                <Red
                  naziv="VPC"
                  v={`${cijena(artikal.veleprodajna_cijena)} → ${cijena(vpcIzMpc(artikal))}`}
                  jako
                />
                <Red naziv="Na stanju" v={`${kol(artikal.zaliha)} ${artikal.jedinica_mjere}`} />
                <Red
                  naziv="Razlika (bez PDV)"
                  v={km(n(artikal.zaliha) * (vpcIzMpc(artikal) - n(artikal.veleprodajna_cijena)))}
                />
              </>
            )}
          </dl>
          <p className="mt-3 text-sm text-ink-muted">
            {nivelacija === "MP"
              ? "Mijenja se MPC artikla, roba u MP magacinu se prevrednuje."
              : "Mijenja se VPC artikla tako da VPC + PDV bude jednaka postojećoj MPC; roba u VP magacinu se prevrednuje."}{" "}
            Nivelacija se upisuje kao dokument sa datumom transfera.
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setNivelacija(null)}
              disabled={nivelacijaRadi}
              className="rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
            >
              Odustani
            </button>
            <button
              type="button"
              onClick={uradiNivelaciju}
              disabled={nivelacijaRadi}
              className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
            >
              {nivelacijaRadi && <Loader2 className="h-4 w-4 animate-spin" />}
              Uradi nivelaciju
            </button>
          </div>
        </Modal>
      )}

      {potvrda && (
        <Modal
          naslov="Zaključenje transfera"
          onZatvori={() => !cuvanje && setPotvrda(false)}
          sirina="max-w-md"
        >
          <p className="text-sm text-ink">
            Prebaciti robu iz <b>{vp?.naziv}</b> u <b>{mp?.naziv}</b>?
          </p>
          <dl className="mt-3 space-y-1 text-sm">
            <Red naziv="Stavki" v={String(stavke.length)} />
            <Red naziv="VP vrijednost" v={km(zbirVP)} />
            <Red naziv="MP vrijednost" v={km(zbirMP)} jako />
          </dl>
          <p className="mt-3 text-sm text-ink-muted">
            Roba odmah prelazi u MP magacin. Kasnija ispravka je moguća samo stornom.
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setPotvrda(false)}
              disabled={cuvanje}
              className="rounded-lg border border-ink-line px-4 py-2 text-sm text-ink hover:bg-brand-bg"
            >
              Odustani
            </button>
            <button
              type="button"
              onClick={zakljuci}
              disabled={cuvanje}
              className="flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
            >
              {cuvanje && <Loader2 className="h-4 w-4 animate-spin" />}
              Zaključi
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Mali znak stanja u listi artikala: "VP 120 kom" */
function ZnakStanja({
  oznaka,
  vrijednost,
  jm,
}: {
  oznaka: "VP" | "MP";
  vrijednost: string;
  jm: string;
}) {
  const v = Number(vrijednost) || 0;
  return (
    <span
      className={`whitespace-nowrap rounded px-1.5 py-0.5 tabular-nums ${
        oznaka === "VP" ? "bg-brand/10 text-brand" : "bg-brand-dark/10 text-brand-dark"
      } ${v === 0 ? "opacity-60" : "font-semibold"}`}
    >
      {oznaka} {kol(v)} {jm}
    </span>
  );
}

/**
 * Pregledno stanje izabranog artikla: VP i MP magacin jedan pored
 * drugog, MPC po transferu i – ako treba – izbor nivelacije.
 */
function StanjeArtikla({
  a,
  kolicina,
  onNivelacija,
}: {
  a: ArtikalTransfera;
  kolicina: number;
  onNivelacija: (v: VrstaNivelacije) => void;
}) {
  const vpStanje = n(a.zaliha);
  const mpStanje = n(a.mp_zaliha);
  const trebaNiv = Number(a.treba_nivelacija) === 1;
  const prekoStanja = kolicina > vpStanje;

  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-brand/30 bg-brand/5 px-4 py-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-brand">VP magacin – stanje</div>
          <div
            className={`mt-1 text-2xl font-bold tabular-nums ${prekoStanja ? "text-danger" : "text-brand"}`}
          >
            {kol(vpStanje)} <span className="text-sm font-medium">{a.jedinica_mjere}</span>
          </div>
          <div className="text-sm text-ink-muted">
            VPC <span className="font-medium text-ink">{cijena(a.veleprodajna_cijena)}</span>
            {kolicina > 0 && !prekoStanja && <> · poslije transfera {kol(vpStanje - kolicina)}</>}
          </div>
        </div>
        <div className="rounded-lg border border-brand-dark/30 bg-brand-dark/5 px-4 py-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-brand-dark">
            MP magacin – stanje
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-brand-dark">
            {kol(mpStanje)} <span className="text-sm font-medium">{a.jedinica_mjere}</span>
          </div>
          <div className="text-sm text-ink-muted">
            MPC{" "}
            <span className={`font-medium ${trebaNiv ? "text-danger" : "text-ink"}`}>
              {km(a.maloprodajna_cijena)}
            </span>
            {kolicina > 0 && !trebaNiv && <> · poslije transfera {kol(mpStanje + kolicina)}</>}
          </div>
        </div>
        <div className="rounded-lg border border-ink-line bg-white px-4 py-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            MPC po transferu
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-ink">{km(a.nova_mpc)}</div>
          <div className="text-sm text-ink-muted">
            VPC {cijena(a.veleprodajna_cijena)} + PDV {km(a.stopa_pdv)}%
          </div>
        </div>
      </div>

      {trebaNiv && (
        <div className="rounded-lg border border-danger/40 bg-danger/5 px-4 py-3 text-sm">
          <div className="flex items-start gap-2 text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              U MP magacinu ima {kol(mpStanje)} {a.jedinica_mjere} po MPC {km(a.maloprodajna_cijena)},
              a VPC + PDV je {km(a.nova_mpc)}. Prenos nije moguć dok se cijene ne usklade – izaberite
              gdje se radi nivelacija:
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNivelacija("MP")}
              className="flex items-center gap-2 rounded-lg border border-brand-dark bg-white px-3 py-1.5 font-medium text-brand-dark hover:bg-brand-dark/10"
            >
              <Scale className="h-4 w-4" /> U MP magacinu: MPC {km(a.maloprodajna_cijena)} →{" "}
              {km(a.nova_mpc)}
            </button>
            <button
              type="button"
              onClick={() => onNivelacija("VP")}
              disabled={!(n(a.maloprodajna_cijena) > 0)}
              className="flex items-center gap-2 rounded-lg border border-brand bg-white px-3 py-1.5 font-medium text-brand hover:bg-brand/10 disabled:opacity-50"
            >
              <Scale className="h-4 w-4" /> U VP magacinu: VPC {cijena(a.veleprodajna_cijena)} →{" "}
              {cijena(vpcIzMpc(a))}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Red({ naziv, v, jako }: { naziv: string; v: string; jako?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${jako ? "font-semibold" : ""}`}>
      <dt className={jako ? "text-ink" : "text-ink-muted"}>{naziv}</dt>
      <dd className="tabular-nums text-ink">{v}</dd>
    </div>
  );
}
