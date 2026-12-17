import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  CheckCircle2,
  Loader2,
  PackageSearch,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  UserSearch,
  X,
} from "lucide-react";
import { apiGet, apiPost } from "../../utils/api";
import {
  cijena,
  danas,
  decimala,
  km,
  kol,
  plusDana,
  uBroj,
  zaServer,
} from "../../utils/brojevi";
import {
  jeSamoJson,
  podesavanjeUredjaja,
  proveriDostupnost,
} from "../../utils/esir";
import { DatumPolje } from "../ui/DatumPolje";
import {
  inputKlasa,
  Odjeljak,
  Polje,
  PorukaGreska,
  PorukaUspjeh,
} from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import { ArtikalIzborModal } from "../kalkulacije/ArtikalIzborModal";
import { PartnerIzborModal } from "../kalkulacije/PartnerIzborModal";
import { prikazPartnera, ucitajPartnere } from "../kalkulacije/TrosakModal";
import type { Artikal, Magacin, Partner, Vrsta } from "../kalkulacije/obracun";
import { EsirFiskalizacija } from "./EsirFiskalizacija";
import {
  NACINI_PLACANJA,
  naciniZaVrstu,
  obracunajRacun,
  obracunajStavku,
  najnizaOsnova,
  type NacinPlacanja,
  type StavkaRacuna,
} from "./obracunRacuna";

const PRAZAN_UNOS = { kolicina: "", cijena: "", rabat: "", osnova: "" };
type Unos = typeof PRAZAN_UNOS;

let sljedeciKljuc = 1;
const MAX_U_LISTI = 30;

// Kolone sa brojevima su uske (koliko treba sadržaju), Artikal dobija ostatak širine
const TH = "px-2 py-2 leading-tight";
const TD = "px-2 py-1.5 whitespace-nowrap";

type EsirStanje =
  "provjera" | "online" | "offline" | "nije_podesen" | "samo_json";

/**
 * Unos računa – ista forma za VP i MP (vrsta dolazi iz menija).
 * VP: cijena je VPC bez PDV-a, roba izlazi iz veleprodajnog magacina, kupac obavezan.
 * MP: cijena je MPC sa PDV-om, roba izlazi iz maloprodajnog magacina, kupac nije obavezan.
 *     MPC se uzima iz artikla i ne mijenja se, rabata nema (isto provjerava server).
 * Poslije zaključenja račun se odmah fiskalizuje preko ESIR-a (VP ili MP uređaj).
 */
export function RacuniUnos({ vrsta }: { vrsta: Vrsta }) {
  const jeVP = vrsta === "VP";
  const nazivCijene = jeVP ? "VPC" : "MPC";
  // MP: cijena i rabat su zaključani – unosi se samo količina
  // VP: cijena (VPC artikla) je zaključana; unosi se rabat ILI osnova
  const poljaUnosa: (keyof Unos)[] = jeVP
    ? ["kolicina", "rabat", "osnova"]
    : ["kolicina"];
  const cijenaArtikla = (a: Artikal) =>
    Number(jeVP ? a.veleprodajna_cijena : a.maloprodajna_cijena);

  const [magacini, setMagacini] = useState<Magacin[] | null>(null);
  const [magacinId, setMagacinId] = useState("");
  const [kupci, setKupci] = useState<Partner[] | null>(null);
  const [kupciUcitavanje, setKupciUcitavanje] = useState(true);
  const [kupacPretraga, setKupacPretraga] = useState(false);
  const [artikli, setArtikli] = useState<Artikal[] | null>(null);
  const [artikliUcitavanje, setArtikliUcitavanje] = useState(false);
  const [artikalPretraga, setArtikalPretraga] = useState(false);
  const [osvjeziArtikle, setOsvjeziArtikle] = useState(0);

  // Zaglavlje
  const [kupac, setKupac] = useState<Partner | null>(null);
  // MP: "Razni kupac" = kupac koji dođe ad hoc, bez evidencije (partner_id = NULL)
  const [razniKupac, setRazniKupac] = useState(!jeVP);
  const [datumRacuna, setDatumRacuna] = useState(danas());
  const [datumValute, setDatumValute] = useState(danas());
  const [valutaRucno, setValutaRucno] = useState(false);
  const [nacin, setNacin] = useState<NacinPlacanja>(
    jeVP ? "virman" : "gotovina",
  );
  const [napomena, setNapomena] = useState("");
  const [izborKupca, setIzborKupca] = useState(false);
  const [izborArtikla, setIzborArtikla] = useState(false);

  // Stavke
  const [stavke, setStavke] = useState<StavkaRacuna[]>([]);
  const [artikal, setArtikal] = useState<Artikal | null>(null);
  const [unos, setUnos] = useState<Unos>(PRAZAN_UNOS);
  // VP: šta je operater zadnje kucao – rabat ili osnovu (drugo se računa)
  const [izvor, setIzvor] = useState<"rabat" | "osnova">("rabat");
  const [izmjenaKljuc, setIzmjenaKljuc] = useState<number | null>(null);
  const [greskaStavke, setGreskaStavke] = useState("");
  const poljaRef = useRef<Partial<Record<keyof Unos, HTMLInputElement | null>>>(
    {},
  );

  // Zaključenje i fiskalizacija
  const [potvrda, setPotvrda] = useState(false);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");
  const [fiskalizacija, setFiskalizacija] = useState<{
    id: number;
    oznaka: string;
  } | null>(null);
  const [esir, setEsir] = useState<EsirStanje>("provjera");

  // Poruka o zaključenom računu se sama skloni poslije 5 s; tajmer kreće
  // tek kad se zatvori prozor fiskalizacije, da operater stigne da je vidi.
  useEffect(() => {
    if (!uspjeh || fiskalizacija) return;
    const t = setTimeout(() => setUspjeh(""), 5000);
    return () => clearTimeout(t);
  }, [uspjeh, fiskalizacija]);

  // Magacin je određen vrstom računa (VP -> veleprodajni, MP -> maloprodajni)
  // i operater ga ne mijenja; ako ih ima više – prvi po šifri.
  // Kupci: svi partneri (i dobavljač može kupiti).
  useEffect(() => {
    let otkazano = false;
    apiGet<{ magacini: Magacin[] }>("/api/magacini")
      .then((r) => {
        if (otkazano) return;
        const m = r.magacini
          .filter((x) => x.vrsta === (jeVP ? "veleprodaja" : "maloprodaja"))
          .sort((a, b) => a.sifra.localeCompare(b.sifra));
        setMagacini(m);
        if (m.length > 0) setMagacinId(String(m[0].id));
      })
      .catch((e: Error) => !otkazano && setGreska(e.message));
    apiGet<{ partneri: Partner[]; imaJos: boolean }>(
      "/api/partneri?aktivni=1&svi=1",
    )
      .then((r) => !otkazano && !r.imaJos && setKupci(r.partneri))
      .catch(() => {})
      .finally(() => !otkazano && setKupciUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [jeVP]);

  // Artikli sa zalihom izabranog magacina; ponovo poslije svakog računa
  useEffect(() => {
    if (!magacinId) return;
    let otkazano = false;
    setArtikliUcitavanje(true);
    apiGet<{ artikli: Artikal[]; imaJos: boolean }>(
      `/api/racuni/artikli?magacinId=${magacinId}&svi=1`,
    )
      .then((r) => !otkazano && setArtikli(r.imaJos ? null : r.artikli))
      .catch(() => !otkazano && setArtikli(null))
      .finally(() => !otkazano && setArtikliUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [magacinId, osvjeziArtikle]);

  const ucitajArtikle = useCallback(
    (tekst: string) => {
      const p = new URLSearchParams({ magacinId });
      if (tekst) p.set("pretraga", tekst);
      return apiGet<{ artikli: Artikal[] }>(`/api/racuni/artikli?${p}`).then(
        (r) => r.artikli.slice(0, MAX_U_LISTI),
      );
    },
    [magacinId],
  );

  // ESIR: podešen + dostupan (samo informativno; fiskalizacija provjerava ponovo)
  const provjeriEsir = useCallback(async () => {
    setEsir("provjera");
    try {
      if (await jeSamoJson()) return setEsir("samo_json");
      if (!(await podesavanjeUredjaja(vrsta))) return setEsir("nije_podesen");
      setEsir((await proveriDostupnost(vrsta)) ? "online" : "offline");
    } catch {
      setEsir("offline");
    }
  }, [vrsta]);

  useEffect(() => {
    void provjeriEsir();
  }, [provjeriEsir]);

  // Valuta: virman = datum + rok plaćanja kupca; ostalo = datum računa
  useEffect(() => {
    if (valutaRucno || !datumRacuna) return;
    setDatumValute(
      nacin === "virman"
        ? plusDana(datumRacuna, kupac?.rok_placanja_dana ?? 0)
        : datumRacuna,
    );
  }, [datumRacuna, kupac, nacin, valutaRucno]);

  const { redovi, zbir } = useMemo(
    () => obracunajRacun(stavke, vrsta),
    [stavke, vrsta],
  );
  const magacinIzabran =
    magacini?.find((m) => String(m.id) === magacinId) ?? null;

  const zaglavljeKompletno =
    !!magacinId &&
    (jeVP ? !!kupac : razniKupac || !!kupac) &&
    (nacin !== "virman" || !!kupac) &&
    !!datumRacuna &&
    !!datumValute &&
    datumValute >= datumRacuna;

  // ── Unos stavke ──────────────────────────────────────────────────────
  const jeUsluga = (a: Artikal) => Number(a.vodi_zalihu) === 0;

  const izaberiArtikal = (a: Artikal | null) => {
    setArtikal(a);
    setGreskaStavke("");
    if (!a) return;
    if (stavke.some((s) => s.artikal.id === a.id && s.kljuc !== izmjenaKljuc)) {
      setGreskaStavke(
        `Artikal "${a.naziv}" je već na računu – izmijenite tu stavku.`,
      );
      setArtikal(null);
      return;
    }
    if (!jeUsluga(a) && Number(a.zaliha ?? 0) <= 0) {
      setGreskaStavke(`Artikla "${a.naziv}" nema na stanju u ovom magacinu.`);
    }
    const c = Number(jeVP ? a.veleprodajna_cijena : a.maloprodajna_cijena);
    if (!(c > 0)) {
      setGreskaStavke(
        `Artikal "${a.naziv}" nema ${nazivCijene} – prvo uradite kalkulaciju ili nivelaciju.`,
      );
    }
    setUnos((u) => ({
      ...u,
      cijena: c > 0 ? String(c) : "",
      rabat: !jeVP
        ? ""
        : u.rabat ||
          (Number(kupac?.rabat_procenat ?? 0) > 0
            ? Number(kupac!.rabat_procenat).toFixed(2).replace(".", ",")
            : ""),
    }));
    setTimeout(() => poljaRef.current.kolicina?.focus(), 0);
  };

  const ocistiUnos = () => {
    setArtikal(null);
    setUnos(PRAZAN_UNOS);
    setIzvor("rabat");
    setIzmjenaKljuc(null);
    setGreskaStavke("");
  };

  const dodajStavku = () => {
    setGreskaStavke("");
    if (!artikal) return setGreskaStavke("Izaberite artikal.");
    // Cijena uvijek iz artikla (VPC ili MPC); MP nema rabata
    const ca = cijenaArtikla(artikal);
    const u: Unos = {
      ...unos,
      cijena: ca > 0 ? String(ca) : "",
      rabat: jeVP && izvor === "rabat" ? unos.rabat : "",
      osnova: jeVP && izvor === "osnova" ? unos.osnova : "",
    };
    const k = uBroj(u.kolicina);
    const c = uBroj(u.cijena);
    const r = uBroj(u.rabat);
    if (!(k > 0)) return setGreskaStavke("Količina mora biti veća od 0.");
    if (decimala(unos.kolicina) > 3)
      return setGreskaStavke("Količina – najviše 3 decimale.");
    if (!(c > 0))
      return setGreskaStavke(
        `Artikal nema ${nazivCijene} – prvo uradite kalkulaciju ili nivelaciju.`,
      );
    if (decimala(u.cijena) > 4)
      return setGreskaStavke("Cijena – najviše 4 decimale.");
    if (izvor === "rabat" || !jeVP) {
      if (!Number.isFinite(r) || r < 0 || r >= 100)
        return setGreskaStavke("Rabat mora biti od 0 do manje od 100.");
      if (decimala(u.rabat) > 2)
        return setGreskaStavke("Rabat – najviše 2 decimale.");
    } else {
      const o = uBroj(u.osnova);
      if (!(o > 0)) return setGreskaStavke("Unesite osnovu (veću od 0).");
      if (decimala(u.osnova) > 4)
        return setGreskaStavke("Osnova – najviše 4 decimale.");
      if (o > c)
        return setGreskaStavke(`Osnova ne može biti veća od VPC (${km(c)}).`);
    }
    if (jeVP) {
      const min = najnizaOsnova(artikal);
      const osn = obracunajStavku(
        { kljuc: 0, artikal, ...u, izvor },
        vrsta,
      ).cijenaBezPdv;
      if (osn < min)
        return setGreskaStavke(
          `Osnova ${km(osn)} je ispod nabavne cijene ${km(min)} – smanjite rabat.`,
        );
    }
    if (!jeUsluga(artikal) && k > Number(artikal.zaliha ?? 0)) {
      return setGreskaStavke(
        `Na stanju je samo ${kol(artikal.zaliha ?? 0)} ${artikal.jedinica_mjere}.`,
      );
    }

    const nova: StavkaRacuna = {
      kljuc: izmjenaKljuc ?? sljedeciKljuc++,
      artikal,
      ...u,
      izvor: jeVP ? izvor : "rabat",
    };
    setStavke((prev) =>
      izmjenaKljuc
        ? prev.map((s) => (s.kljuc === izmjenaKljuc ? nova : s))
        : [...prev, nova],
    );
    ocistiUnos();
  };

  const izmijeniStavku = (s: StavkaRacuna) => {
    setIzmjenaKljuc(s.kljuc);
    setArtikal(s.artikal);
    setUnos({
      kolicina: s.kolicina,
      cijena: s.cijena,
      rabat: s.rabat,
      osnova: s.osnova,
    });
    setIzvor(s.izvor);
    setTimeout(() => poljaRef.current.kolicina?.focus(), 0);
  };

  const ukloniStavku = (s: StavkaRacuna) => {
    setStavke((prev) => prev.filter((x) => x.kljuc !== s.kljuc));
    if (izmjenaKljuc === s.kljuc) ocistiUnos();
  };

  const naEnter =
    (polje: keyof Unos) => (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const sledece = poljaUnosa[poljaUnosa.indexOf(polje) + 1];
      if (sledece) poljaRef.current[sledece]?.focus();
      else dodajStavku();
    };

  // ── Zaključenje ──────────────────────────────────────────────────────
  const ponistiSve = () => {
    setKupac(null);
    setRazniKupac(!jeVP);
    setDatumRacuna(danas());
    setValutaRucno(false);
    setNacin(jeVP ? "virman" : "gotovina");
    setNapomena("");
    setStavke([]);
    ocistiUnos();
    setGreska("");
  };

  const provjeri = (): string | null => {
    if (!magacinId)
      return `Nema aktivnog ${jeVP ? "veleprodajnog" : "maloprodajnog"} magacina.`;
    if (jeVP && !kupac) return "Na veleprodajnom računu kupac je obavezan.";
    if (!jeVP && !razniKupac && !kupac)
      return 'Izaberite kupca ili označite "Razni kupac".';
    if (nacin === "virman" && !kupac)
      return "Plaćanje virmanom zahtijeva kupca.";
    if (!datumRacuna || !datumValute) return "Unesite datum računa i valute.";
    if (datumValute < datumRacuna)
      return "Datum valute ne može biti prije datuma računa.";
    if (stavke.length === 0) return "Račun nema stavki.";
    if (artikal)
      return "Stavka u unosu nije dodata – dodajte je ili poništite unos.";
    return null;
  };

  const pokreniZakljucenje = () => {
    setUspjeh("");
    const g = provjeri();
    setGreska(g ?? "");
    if (!g) setPotvrda(true);
  };

  const zakljuci = async () => {
    setCuvanje(true);
    setGreska("");
    try {
      const r = await apiPost<{
        racun: {
          id: number;
          vrsta_racuna: string;
          broj: number;
          godina: number;
        };
      }>("/api/racuni", {
        vrsta,
        magacinId: Number(magacinId),
        partnerId: !jeVP && razniKupac ? null : (kupac?.id ?? null),
        datumRacuna,
        datumValute,
        nacinPlacanja: nacin,
        napomena: napomena.trim() || null,
        stavke: stavke.map((s) => ({
          artikalId: s.artikal.id,
          kolicina: zaServer(s.kolicina),
          rabat: jeVP && s.izvor === "rabat" ? zaServer(s.rabat) : "0",
          osnova: jeVP && s.izvor === "osnova" ? zaServer(s.osnova) : null,
        })),
      });
      const rc = r.racun;
      const oznaka = `${rc.vrsta_racuna} ${rc.broj}/${rc.godina}`;
      setPotvrda(false);
      ponistiSve();
      setUspjeh(`Račun ${oznaka} je zaključen.`);
      setOsvjeziArtikle((x) => x + 1);
      // Uvijek: ESIR dostupan = fiskalizacija; inače se prikaže JSON zahtjeva
      setFiskalizacija({ id: rc.id, oznaka });
    } catch (err) {
      setPotvrda(false);
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  // VP: osnova (VPC − rabat) i PDV po jedinici za stavku u unosu – samo prikaz
  const obracunUnosa =
    jeVP && artikal && uBroj(unos.cijena) > 0
      ? obracunajStavku({ kljuc: 0, artikal, ...unos, izvor }, vrsta)
      : null;

  // onemoguceno = izgleda kao zaključano polje (sivo)
  const prikazPolje = (
    vrijednost: number | null,
    sirina: string,
    naslov: string,
    onemoguceno = false,
  ) => (
    <div
      className={`${inputKlasa} ${sirina} text-right tabular-nums ${
        onemoguceno
          ? "cursor-not-allowed bg-brand-bg text-ink-muted"
          : "cursor-default bg-brand-bg font-semibold text-brand-dark"
      }`}
      title={naslov}
    >
      {vrijednost === null ? "–" : km(vrijednost)}
    </div>
  );

  // Rabat sa 2 decimale ("5" -> "5,00"); neispravan unos ostaje da ga provjera prijavi
  const dvijeDecimale = (v: string) => {
    const x = uBroj(v);
    return v.trim() === "" || !Number.isFinite(x)
      ? v
      : x.toFixed(2).replace(".", ",");
  };
  const formatiraj = (polje: "rabat" | "osnova") => () =>
    setUnos((u) => ({ ...u, [polje]: dvijeDecimale(u[polje]) }));
  // Broj za polje za unos: 2 decimale, zarez, bez separatora hiljada
  const zaPolje = (x: number) => x.toFixed(2).replace(".", ",");

  // VP: polje koje operater nije kucao pokazuje izračunatu vrijednost
  const vrijednostPolja = (polje: keyof Unos) => {
    if (jeVP && polje === "rabat" && izvor === "osnova")
      return obracunUnosa ? zaPolje(obracunUnosa.rabat) : "";
    if (jeVP && polje === "osnova" && izvor === "rabat")
      return obracunUnosa ? zaPolje(obracunUnosa.cijenaBezPdv) : "";
    return unos[polje];
  };

  const brojPolje = (polje: keyof Unos, sirina: string) => {
    const zakljucano = !poljaUnosa.includes(polje);
    return (
      <input
        ref={(el) => (poljaRef.current[polje] = el)}
        className={`${inputKlasa} ${sirina} text-right ${
          !zakljucano
            ? ""
            : jeVP
              ? "cursor-not-allowed bg-brand-bg text-ink-muted"
              : "cursor-not-allowed bg-brand-bg font-semibold text-brand"
        }`}
        inputMode="decimal"
        disabled={!artikal || zakljucano}
        readOnly={zakljucano}
        tabIndex={zakljucano ? -1 : undefined}
        title={
          zakljucano ? "Cijena se uzima iz artikla i ne mijenja se" : undefined
        }
        value={
          zakljucano && unos[polje]
            ? km(uBroj(unos[polje]))
            : vrijednostPolja(polje)
        }
        onChange={(e) => {
          const v = e.target.value;
          setUnos((u) => ({ ...u, [polje]: v }));
          if (polje === "rabat" || polje === "osnova") setIzvor(polje);
        }}
        onBlur={
          polje === "rabat" || polje === "osnova"
            ? formatiraj(polje)
            : undefined
        }
        onKeyDown={naEnter(polje)}
      />
    );
  };

  const ESIR_ZNAK: Record<EsirStanje, { tekst: string; klasa: string }> = {
    provjera: {
      tekst: "ESIR: provjera...",
      klasa: "bg-brand-bg text-ink-muted",
    },
    online: { tekst: "ESIR: dostupan", klasa: "bg-ok/10 text-ok" },
    offline: {
      tekst: "ESIR: nije dostupan",
      klasa: "bg-danger/10 text-danger",
    },
    nije_podesen: {
      tekst: "ESIR: nije podešen",
      klasa: "bg-danger/10 text-danger",
    },
    samo_json: {
      tekst: "ESIR: test (samo JSON)",
      klasa: "bg-brand/10 text-brand",
    },
  };

  return (
    // VP i MP imaju različitu pozadinu da se odmah vidi koji je račun otvoren
    <div className={`-m-8 flex-1 space-y-5 p-8 ${jeVP ? "bg-brand/10" : ""}`}>
      <div className="-mt-[22px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-dark">
            Račun {jeVP ? "veleprodaje" : "maloprodaje"}
          </h1>
          <p className="text-sm text-ink-muted">
            {jeVP
              ? "Cijena je VPC bez PDV-a. Roba izlazi iz veleprodajnog magacina."
              : "Cijena je MPC sa PDV-om. Roba izlazi iz maloprodajnog magacina."}
          </p>
        </div>
        <div className="flex items-end gap-3">
          <button
            type="button"
            onClick={() => void provjeriEsir()}
            title="Provjeri ESIR ponovo"
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium ${ESIR_ZNAK[esir].klasa}`}
          >
            <RotateCw
              className={`h-3.5 w-3.5 ${esir === "provjera" ? "animate-spin" : ""}`}
            />
            {ESIR_ZNAK[esir].tekst}
          </button>
          <div className="w-72">
            <Polje label="Magacin" ucitava={!magacini}>
              {/* Samo prikaz – magacin je određen vrstom računa */}
              <div
                className={`${inputKlasa} cursor-default bg-brand-bg text-ink`}
                title="Magacin je određen vrstom računa i ne mijenja se"
              >
                {magacinIzabran
                  ? `${magacinIzabran.sifra} – ${magacinIzabran.naziv}`
                  : "–"}
              </div>
            </Polje>
          </div>
        </div>
      </div>

      <PorukaUspjeh tekst={uspjeh} />
      {magacini && magacini.length === 0 && (
        <PorukaGreska
          tekst={`Nema aktivnog ${jeVP ? "veleprodajnog" : "maloprodajnog"} magacina.`}
        />
      )}

      {/* Kupac i plaćanje */}
      <section
        className={`rounded-2xl border p-6 shadow-sm transition-colors duration-300 ${
          zaglavljeKompletno
            ? "border-ok/50 bg-ok/10"
            : "border-ink-line/60 bg-white"
        }`}
      >
        <Odjeljak naslov="Kupac i plaćanje">
          <div className="grid gap-3 md:grid-cols-6">
            <div className="md:col-span-3">
              <Polje
                label="Kupac"
                obavezno={jeVP}
                ucitava={kupciUcitavanje || kupacPretraga}
              >
                {!jeVP && razniKupac ? (
                  <div className="flex gap-2">
                    <div
                      className={`${inputKlasa} flex-1 cursor-default bg-brand-bg font-medium text-brand-dark`}
                      title="Kupac koji dođe ad hoc – podaci o kupcu se ne vode"
                    >
                      Razni kupac{" "}
                      <span className="font-normal text-ink-muted">
                        · bez evidencije kupca
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRazniKupac(false)}
                      className="shrink-0 rounded-lg border border-ink-line px-3 text-sm text-ink hover:bg-brand-bg hover:text-brand"
                    >
                      Izaberi kupca
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                      <PretragaIzbor<Partner>
                        onUcitavanje={setKupacPretraga}
                        izabrano={kupac}
                        oznaka={(p) => `${p.sifra} – ${p.naziv}`}
                        ucitaj={(t) => ucitajPartnere(t)}
                        lokalno={(t) => {
                          if (!kupci) return null;
                          const x = t.toLowerCase();
                          return (
                            x
                              ? kupci.filter((p) =>
                                  [p.sifra, p.naziv, p.jib, p.mjesto].some(
                                    (v) => v?.toLowerCase().includes(x),
                                  ),
                                )
                              : kupci
                          ).slice(0, MAX_U_LISTI);
                        }}
                        prikaz={prikazPartnera}
                        onIzbor={setKupac}
                        placeholder="Pretraga po nazivu, šifri ili JIB-u"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setIzborKupca(true)}
                      title="Detaljan izbor kupca"
                      className="shrink-0 rounded-lg border border-ink-line px-2.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                    >
                      <UserSearch className="h-4 w-4" />
                    </button>
                    {!jeVP && (
                      <button
                        type="button"
                        onClick={() => {
                          setKupac(null);
                          setRazniKupac(true);
                          if (nacin === "virman") setNacin("gotovina");
                        }}
                        title="Kupac bez evidencije"
                        className="shrink-0 rounded-lg border border-ink-line px-3 text-sm text-ink hover:bg-brand-bg hover:text-brand"
                      >
                        Razni kupac
                      </button>
                    )}
                  </div>
                )}
              </Polje>
            </div>
            <Polje label="Način plaćanja" obavezno>
              <select
                className={inputKlasa}
                value={nacin}
                onChange={(e) => setNacin(e.target.value as NacinPlacanja)}
              >
                {naciniZaVrstu(vrsta).map((n) => (
                  <option key={n.value} value={n.value}>
                    {n.label}
                  </option>
                ))}
              </select>
            </Polje>
            <Polje label="Datum računa" obavezno>
              <DatumPolje value={datumRacuna} onChange={setDatumRacuna} />
            </Polje>
            <Polje label="Datum valute" obavezno>
              <DatumPolje
                value={datumValute}
                onChange={(v) => {
                  setValutaRucno(true);
                  setDatumValute(v);
                }}
              />
            </Polje>
          </div>
          {kupac && !(!jeVP && razniKupac) && (
            <p className="mt-2 text-xs text-ink-muted">
              JIB {kupac.jib ?? "–"} · rok plaćanja {kupac.rok_placanja_dana}{" "}
              dana
              {jeVP &&
                Number(kupac.rabat_procenat ?? 0) > 0 &&
                ` · dogovoreni rabat ${km(kupac.rabat_procenat)}% (predlaže se na stavkama)`}
            </p>
          )}
        </Odjeljak>
      </section>

      {/* Stavke */}
      <section className="rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
        <Odjeljak naslov={izmjenaKljuc ? "Izmjena stavke" : "Stavke"}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[340px] flex-1">
              <Polje
                label="Artikal"
                ucitava={artikliUcitavanje || artikalPretraga}
              >
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <PretragaIzbor<Artikal>
                      onUcitavanje={setArtikalPretraga}
                      izabrano={artikal}
                      oznaka={(a) =>
                        `${a.sifra} – ${a.naziv} (${a.jedinica_mjere})`
                      }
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
                        <div className="flex justify-between gap-3">
                          <span>
                            <span className="font-mono text-ink-muted">
                              {a.sifra}
                            </span>{" "}
                            {a.naziv}
                          </span>
                          <span className="whitespace-nowrap text-ink-muted">
                            {jeUsluga(a)
                              ? "usluga"
                              : `stanje ${kol(a.zaliha ?? 0)} ${a.jedinica_mjere}`}{" "}
                            ·{" "}
                            {cijena(
                              jeVP
                                ? a.veleprodajna_cijena
                                : a.maloprodajna_cijena,
                            )}
                          </span>
                        </div>
                      )}
                      onIzbor={izaberiArtikal}
                      placeholder={
                        magacinId
                          ? "Pretraga po šifri, nazivu ili barkodu"
                          : "Nema magacina"
                      }
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIzborArtikla(true)}
                    disabled={!magacinId}
                    title="Detaljan izbor artikla"
                    className="shrink-0 rounded-lg border border-ink-line px-2.5 text-ink-muted hover:bg-brand-bg hover:text-brand disabled:opacity-50"
                  >
                    <PackageSearch className="h-4 w-4" />
                  </button>
                </div>
              </Polje>
            </div>
            <Polje label="Količina" centar>
              {brojPolje("kolicina", "w-[96px]")}
            </Polje>
            <Polje label={nazivCijene} centar>
              {brojPolje("cijena", "w-[112px]")}
            </Polje>
            {jeVP && (
              <>
                <Polje label="Rab" centar>
                  {brojPolje("rabat", "w-[80px]")}
                </Polje>
                <Polje label="Osnova" centar>
                  {brojPolje("osnova", "w-[112px]")}
                </Polje>
                <Polje label="PDV" centar>
                  {prikazPolje(
                    obracunUnosa
                      ? obracunUnosa.cijenaSaPdv - obracunUnosa.cijenaBezPdv
                      : null,
                    "w-[96px]",
                    "PDV po jedinici",
                    true,
                  )}
                </Polje>
              </>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={dodajStavku}
                disabled={!artikal}
                className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />{" "}
                {izmjenaKljuc ? "Sačuvaj" : "Dodaj"}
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
            <p className="mt-2 text-xs text-ink-muted">
              {jeUsluga(artikal) ? (
                "usluga (bez zalihe)"
              ) : (
                <>
                  na stanju{" "}
                  <span className="text-sm font-bold text-brand-dark">
                    {kol(artikal.zaliha ?? 0)} {artikal.jedinica_mjere}
                  </span>
                </>
              )}{" "}
              · trenutna {jeVP ? "VPC" : "MPC"}{" "}
              {cijena(
                jeVP
                  ? artikal.veleprodajna_cijena
                  : artikal.maloprodajna_cijena,
              )}
              {jeVP && (
                <> · najniža osnova (nabavna) {km(najnizaOsnova(artikal))}</>
              )}
            </p>
          )}
          <PorukaGreska tekst={greskaStavke} />

          <div className="mt-4 overflow-x-auto rounded-lg border border-ink-line shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-brand-dark text-left text-xs uppercase tracking-wide text-white">
                <tr>
                  <th className={TH}>Rb</th>
                  <th className={`${TH} w-full`}>Artikal</th>
                  <th className={TH}>JM</th>
                  <th className={`${TH} text-right`}>Količina</th>
                  <th className={`${TH} text-right`}>{jeVP ? "VPC" : "MPC"}</th>
                  {jeVP && <th className={`${TH} text-right`}>Rab</th>}
                  <th className={`${TH} text-right`}>Osnova</th>
                  <th className={`${TH} text-right`}>Osnovica</th>
                  <th className={`${TH} text-right`}>PDV</th>
                  {jeVP && <th className={`${TH} text-right`}>MPC</th>}
                  <th className={`${TH} text-right`}>Iznos</th>
                  <th className={TH} />
                </tr>
              </thead>
              <tbody>
                {redovi.map((r, i) => (
                  <tr
                    key={r.stavka.kljuc}
                    className={`border-t border-ink-line text-ink ${
                      r.stavka.kljuc === izmjenaKljuc
                        ? "bg-brand/15 outline outline-2 -outline-offset-2 outline-brand"
                        : `${i % 2 ? "bg-brand-bg" : "bg-white"} hover:bg-brand/10`
                    }`}
                  >
                    <td className={`${TD} text-ink-muted`}>{i + 1}</td>
                    <td className={`${TD} whitespace-normal font-semibold`}>
                      <span className="font-mono font-normal text-ink-muted">
                        {r.stavka.artikal.sifra}
                      </span>{" "}
                      {r.stavka.artikal.naziv}
                    </td>
                    <td className={TD}>{r.stavka.artikal.jedinica_mjere}</td>
                    <td
                      className={`${TD} text-right font-semibold tabular-nums`}
                    >
                      {kol(r.kolicina)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {cijena(uBroj(r.stavka.cijena))}
                    </td>
                    {jeVP && (
                      <td className={`${TD} text-right tabular-nums`}>
                        {km(r.rabat)}
                      </td>
                    )}
                    <td className={`${TD} text-right tabular-nums`}>
                      {cijena(r.cijenaBezPdv)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(r.osnovica)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(r.pdv)}
                    </td>
                    {/* MP: MPC je već prva kolona cijene */}
                    {jeVP && (
                      <td className={`${TD} text-right tabular-nums`}>
                        {km(r.cijenaSaPdv)}
                      </td>
                    )}
                    <td
                      className={`${TD} text-right font-semibold tabular-nums text-brand`}
                    >
                      {km(r.iznos)}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-right`}>
                      <button
                        type="button"
                        onClick={() => izmijeniStavku(r.stavka)}
                        className="rounded p-1.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                        title="Izmijeni"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => ukloniStavku(r.stavka)}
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
                    <td
                      colSpan={jeVP ? 12 : 10}
                      className="px-3 py-6 text-center text-ink-muted"
                    >
                      Još nema stavki. Izaberite artikal i unesite količinu.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Odjeljak>
      </section>

      {/* Napomena i rekapitulacija */}
      <section className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
          <Polje label="Napomena">
            <textarea
              className={inputKlasa}
              rows={4}
              maxLength={500}
              value={napomena}
              onChange={(e) => setNapomena(e.target.value)}
            />
          </Polje>
        </div>
        <div className="overflow-hidden rounded-2xl border border-ink-line/60 bg-white shadow-sm">
          <h2 className="bg-brand-dark px-6 py-2.5 text-xs font-semibold uppercase tracking-wide text-white">
            Rekapitulacija
          </h2>
          <dl className="divide-y divide-ink-line/70 px-6 py-2 text-sm">
            <Red
              naziv="Vrijednost sa PDV prije rabata"
              iznos={zbir.bezRabata}
            />
            <Red naziv="Rabat" iznos={zbir.rabat} />
            <Red naziv="Osnovica (bez PDV)" iznos={zbir.osnovica} />
            <Red naziv="PDV" iznos={zbir.pdv} />
            <Red naziv="Za plaćanje" iznos={zbir.zaPlacanje} jako />
          </dl>
        </div>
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
          <CheckCircle2 className="h-4 w-4" /> Zaključi račun
        </button>
      </div>

      {izborArtikla && (
        <ArtikalIzborModal
          artikli={artikli}
          jeVP={jeVP}
          prikaziZalihu
          ucitaj={ucitajArtikle}
          naKalkulaciji={
            new Set(
              stavke
                .filter((s) => s.kljuc !== izmjenaKljuc)
                .map((s) => s.artikal.id),
            )
          }
          oznakaVec="na računu"
          onIzbor={(a) => {
            setIzborArtikla(false);
            izaberiArtikal(a);
          }}
          onZatvori={() => setIzborArtikla(false)}
        />
      )}

      {izborKupca && (
        <PartnerIzborModal
          naslov="Izbor kupca"
          partneri={kupci}
          onIzbor={(p) => {
            setKupac(p);
            setRazniKupac(false);
            setIzborKupca(false);
          }}
          onZatvori={() => setIzborKupca(false)}
        />
      )}

      {potvrda && (
        <Modal
          naslov="Zaključenje računa"
          onZatvori={() => !cuvanje && setPotvrda(false)}
          sirina="max-w-md"
        >
          <p className="text-sm text-ink">
            Zaključiti {jeVP ? "VP" : "MP"} račun
            {kupac ? (
              <>
                {" "}
                za kupca <b>{kupac.naziv}</b>
              </>
            ) : (
              " za krajnjeg kupca"
            )}
            ?
          </p>
          <dl className="mt-3 space-y-1 text-sm">
            <Red naziv="Stavki" tekst={String(stavke.length)} />
            <Red
              naziv="Način plaćanja"
              tekst={NACINI_PLACANJA.find((n) => n.value === nacin)?.label}
            />
            <Red naziv="Za plaćanje" iznos={zbir.zaPlacanje} jako />
          </dl>
          <p className="mt-3 text-sm text-ink-muted">
            Roba odmah izlazi sa stanja.{" "}
            {esir === "samo_json"
              ? "Test režim – poslije čuvanja prikazuje se JSON za ESIR (ništa se ne šalje)."
              : esir === "nije_podesen"
                ? "ESIR nije podešen – račun se čuva, a prikazuje se JSON za ESIR."
                : esir === "offline"
                  ? "ESIR trenutno nije dostupan – račun se čuva, prikazuje se JSON za ESIR, a fiskalizacija se može ponoviti iz pregleda."
                  : "Poslije čuvanja račun se šalje na ESIR."}{" "}
            Kasnija ispravka je moguća samo stornom.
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

      {fiskalizacija && (
        <EsirFiskalizacija
          racunId={fiskalizacija.id}
          oznaka={`Račun ${fiskalizacija.oznaka}`}
          onZatvori={(ok) => {
            if (ok)
              setUspjeh(
                `Račun ${fiskalizacija.oznaka} je zaključen i fiskalizovan.`,
              );
            setFiskalizacija(null);
          }}
        />
      )}
    </div>
  );
}

function Red({
  naziv,
  iznos,
  tekst,
  jako,
}: {
  naziv: string;
  iznos?: number;
  tekst?: string;
  jako?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 py-1.5 ${jako ? "font-semibold" : ""} text-ink`}
    >
      <dt className={jako ? "" : "text-ink-muted"}>{naziv}</dt>
      <dd className="tabular-nums">{tekst ?? km(iznos ?? 0)}</dd>
    </div>
  );
}
