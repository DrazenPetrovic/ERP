import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CheckCircle2, Loader2, PackageSearch, Pencil, Plus, Trash2, UserSearch, X } from "lucide-react";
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
import { DatumPolje } from "../ui/DatumPolje";
import { inputKlasa, Odjeljak, Polje, PorukaGreska, PorukaUspjeh } from "../ui/Forma";
import { Modal } from "../ui/Modal";
import { PretragaIzbor } from "../ui/PretragaIzbor";
import {
  fakturnaCijena,
  imaZalihu,
  jeIno,
  obracunaj,
  zbirRacuna,
  type Artikal,
  type Magacin,
  type Partner,
  type RacunTroska,
  type Stavka,
  type Vrsta,
  type VrstaTroska,
} from "./obracun";
import { ArtikalIzborModal } from "./ArtikalIzborModal";
import { PartnerIzborModal } from "./PartnerIzborModal";
import { prikazPartnera, TrosakModal, ucitajPartnere } from "./TrosakModal";

interface Sifarnici {
  magacini: Magacin[];
  vrsteTroskova: VrstaTroska[];
  standardnaStopaPdv: string;
}

const PRAZAN_UNOS = { kolicina: "", cijena: "", rabat: "", akcijskiRabat: "", prodajna: "" };
type Unos = typeof PRAZAN_UNOS;
const POLJA_UNOSA: (keyof Unos)[] = ["kolicina", "cijena", "rabat", "akcijskiRabat", "prodajna"];

let sljedeciKljuc = 1;
const MAX_U_LISTI = 30;

const ucitajArtikle = (tekst: string) => {
  const p = new URLSearchParams({ aktivni: "1" });
  if (tekst) p.set("pretraga", tekst);
  return apiGet<{ artikli: Artikal[] }>(`/api/artikli?${p}`).then((r) =>
    r.artikli.filter(imaZalihu).slice(0, MAX_U_LISTI),
  );
};

// Pretraga po već učitanoj listi; null = lista još nije učitana
const filtriraj = <T,>(
  lista: T[] | null,
  tekst: string,
  polja: (t: T) => (string | null)[],
): T[] | null => {
  if (!lista) return null;
  const t = tekst.toLowerCase();
  const nadjeni = t
    ? lista.filter((x) => polja(x).some((p) => p?.toLowerCase().includes(t)))
    : lista;
  return nadjeni.slice(0, MAX_U_LISTI);
};

const TH = "px-2 py-2";
const TD = "px-2 py-1.5";

/**
 * Unos kalkulacije – ista forma za VP i MP (vrsta dolazi iz menija).
 * VP: unosi se VPC bez PDV-a, roba ulazi u veleprodajni magacin.
 * MP: unosi se MPC sa PDV-om, roba ulazi u maloprodajni magacin.
 */
export function KalkulacijeUnos({ vrsta }: { vrsta: Vrsta }) {
  const jeVP = vrsta === "VP";
  const nazivProdajne = jeVP ? "VPC" : "MPC";

  const [sifarnici, setSifarnici] = useState<Sifarnici | null>(null);
  // Učitani unaprijed (null dok se učitavaju ili ako ih ima previše)
  const [dobavljaci, setDobavljaci] = useState<Partner[] | null>(null);
  const [artikli, setArtikli] = useState<Artikal[] | null>(null);
  const [osvjeziArtikle, setOsvjeziArtikle] = useState(0);
  const [dobavljaciUcitavanje, setDobavljaciUcitavanje] = useState(true);
  const [artikliUcitavanje, setArtikliUcitavanje] = useState(true);
  // Pretraga na serveru (dok lista još nije učitana)
  const [dobavljacPretraga, setDobavljacPretraga] = useState(false);
  const [artikalPretraga, setArtikalPretraga] = useState(false);

  // Zaglavlje
  const [magacinId, setMagacinId] = useState("");
  const [dobavljac, setDobavljac] = useState<Partner | null>(null);
  const [brojFakture, setBrojFakture] = useState("");
  const [datumFakture, setDatumFakture] = useState(danas());
  const [datumKalkulacije, setDatumKalkulacije] = useState(danas());
  const [datumValute, setDatumValute] = useState(danas());
  const [valutaRucno, setValutaRucno] = useState(false);
  const [izborDobavljaca, setIzborDobavljaca] = useState(false);
  const [izborArtikla, setIzborArtikla] = useState(false);
  const [napomena, setNapomena] = useState("");

  // Stavke
  const [stavke, setStavke] = useState<Stavka[]>([]);
  const [artikal, setArtikal] = useState<Artikal | null>(null);
  const [unos, setUnos] = useState<Unos>(PRAZAN_UNOS);
  const [izmjenaKljuc, setIzmjenaKljuc] = useState<number | null>(null);
  const [greskaStavke, setGreskaStavke] = useState("");
  const artikalRef = useRef<HTMLInputElement>(null);
  const poljaRef = useRef<Partial<Record<keyof Unos, HTMLInputElement | null>>>({});

  // Zavisni troškovi
  const [racuni, setRacuni] = useState<RacunTroska[]>([]);
  const [trosakModal, setTrosakModal] = useState<RacunTroska | "novi" | null>(null);

  // Zaključenje
  const [potvrda, setPotvrda] = useState(false);
  const [cuvanje, setCuvanje] = useState(false);
  const [greska, setGreska] = useState("");
  const [uspjeh, setUspjeh] = useState("");

  // Poruka o zaključenoj kalkulaciji se sama skloni poslije 5 s
  useEffect(() => {
    if (!uspjeh) return;
    const t = setTimeout(() => setUspjeh(""), 5000);
    return () => clearTimeout(t);
  }, [uspjeh]);

  const magacini = useMemo(
    () =>
      (sifarnici?.magacini ?? []).filter(
        (m) => m.vrsta === (jeVP ? "veleprodaja" : "maloprodaja"),
      ),
    [sifarnici, jeVP],
  );

  // Pri otvaranju: šifarnici i dobavljači paralelno, a čim stignu
  // dobavljači – artikli. Pretraga onda radi bez čekanja servera.
  // Ako ih ima više nego što stane (imaJos), pretraga ide na server.
  useEffect(() => {
    let otkazano = false;
    apiGet<Sifarnici>("/api/kalkulacije/sifarnici")
      .then((s) => !otkazano && setSifarnici(s))
      .catch((e: Error) => !otkazano && setGreska(e.message));
    apiGet<{ partneri: Partner[]; imaJos: boolean }>(
      // svi partneri – i kupac može postati dobavljač
      "/api/partneri?aktivni=1&svi=1",
    )
      .then((r) => !otkazano && !r.imaJos && setDobavljaci(r.partneri))
      .catch(() => {}) // bez liste pretraga ide na server
      .finally(() => {
        if (otkazano) return;
        setDobavljaciUcitavanje(false);
        setOsvjeziArtikle((x) => x + 1);
      });
    return () => {
      otkazano = true;
    };
  }, []);

  // Artikli: poslije dobavljača i ponovo poslije zaključenja (nove cijene)
  useEffect(() => {
    if (osvjeziArtikle === 0) return;
    let otkazano = false;
    setArtikliUcitavanje(true);
    apiGet<{ artikli: Artikal[]; imaJos: boolean }>("/api/artikli?aktivni=1&svi=1")
      .then((r) => !otkazano && setArtikli(r.imaJos ? null : r.artikli.filter(imaZalihu)))
      .catch(() => {})
      .finally(() => !otkazano && setArtikliUcitavanje(false));
    return () => {
      otkazano = true;
    };
  }, [osvjeziArtikle]);

  // Jedan magacin = izabran automatski
  useEffect(() => {
    if (magacini.length === 1) setMagacinId(String(magacini[0].id));
  }, [magacini]);

  // Valuta = datum fakture + rok plaćanja dobavljača (dok je korisnik ne promijeni)
  useEffect(() => {
    if (!valutaRucno && datumFakture) {
      setDatumValute(plusDana(datumFakture, dobavljac?.rok_placanja_dana ?? 0));
    }
  }, [datumFakture, dobavljac, valutaRucno]);

  // Ino i "u sistemu PDV-a" se ne biraju – dolaze iz izabranog partnera
  // (server ih isto tako određuje iz partnera)
  const inoDobavljac = dobavljac ? jeIno(dobavljac) : false;
  const uSistemuPdv = dobavljac ? Number(dobavljac.pdv_obveznik) === 1 : true;
  const izaberiDobavljaca = (p: Partner | null) => {
    setDobavljac(p);
    setIzborDobavljaca(false);
  };

  // Zaglavlje popunjeno (dobavljač, faktura, datumi) – okvir pozeleni
  const zaglavljeKompletno =
    !!dobavljac &&
    !!brojFakture.trim() &&
    !!datumFakture &&
    !!datumValute &&
    !!datumKalkulacije &&
    datumValute >= datumFakture;

  // PDV se duguje samo domaćem dobavljaču u sistemu PDV-a
  const pdvSeDuguje = uSistemuPdv && !inoDobavljac;
  const { redovi, zbir } = useMemo(
    () => obracunaj(stavke, racuni, vrsta, pdvSeDuguje),
    [stavke, racuni, vrsta, pdvSeDuguje],
  );

  // ── Unos stavke ──────────────────────────────────────────────────────
  const izaberiArtikal = (a: Artikal | null) => {
    setArtikal(a);
    setGreskaStavke("");
    if (!a) return;
    const postojeca = stavke.find((s) => s.artikal.id === a.id && s.kljuc !== izmjenaKljuc);
    if (postojeca) {
      setGreskaStavke(`Artikal "${a.naziv}" je već na kalkulaciji – izmijenite tu stavku.`);
      setArtikal(null);
      return;
    }
    const trenutna = Number(jeVP ? a.veleprodajna_cijena : a.maloprodajna_cijena);
    setUnos((u) => ({ ...u, prodajna: trenutna > 0 ? String(trenutna) : u.prodajna }));
    setTimeout(() => poljaRef.current.kolicina?.focus(), 0);
  };

  const ocistiUnos = () => {
    setArtikal(null);
    setUnos(PRAZAN_UNOS);
    setIzmjenaKljuc(null);
    setGreskaStavke("");
    // Fokus se namjerno ne vraća u Artikal – operater sam bira gdje nastavlja
  };

  const dodajStavku = () => {
    setGreskaStavke("");
    if (!artikal) return setGreskaStavke("Izaberite artikal.");
    const kolicina = uBroj(unos.kolicina);
    const c = uBroj(unos.cijena);
    const r = uBroj(unos.rabat);
    const ar = uBroj(unos.akcijskiRabat);
    const p = uBroj(unos.prodajna);
    // Iste granice kao na serveru (DECIMAL kolone), da greška stigne odmah
    if (!(kolicina > 0)) return setGreskaStavke("Količina mora biti veća od 0.");
    if (decimala(unos.kolicina) > 3) return setGreskaStavke("Količina – najviše 3 decimale.");
    if (!Number.isFinite(c) || c < 0) return setGreskaStavke("Neispravna fakturna cijena.");
    if (decimala(unos.cijena) > 4) return setGreskaStavke("Cijena – najviše 4 decimale.");
    if (!Number.isFinite(r) || r < 0 || r > 100)
      return setGreskaStavke("Rabat mora biti između 0 i 100.");
    if (decimala(unos.rabat) > 2) return setGreskaStavke("Rabat – najviše 2 decimale.");
    if (!Number.isFinite(ar) || ar < 0 || ar > 100)
      return setGreskaStavke("Akcijski rabat mora biti između 0 i 100.");
    if (decimala(unos.akcijskiRabat) > 2)
      return setGreskaStavke("Akcijski rabat – najviše 2 decimale.");
    if (!(p > 0)) return setGreskaStavke(`Unesite ${nazivProdajne}.`);
    if (decimala(unos.prodajna) > 4)
      return setGreskaStavke(`${nazivProdajne} – najviše 4 decimale.`);

    const nova: Stavka = { kljuc: izmjenaKljuc ?? sljedeciKljuc++, artikal, ...unos };
    setStavke((prev) =>
      izmjenaKljuc ? prev.map((s) => (s.kljuc === izmjenaKljuc ? nova : s)) : [...prev, nova],
    );
    ocistiUnos();
  };

  const izmijeniStavku = (s: Stavka) => {
    setIzmjenaKljuc(s.kljuc);
    setArtikal(s.artikal);
    setUnos({
      kolicina: s.kolicina,
      cijena: s.cijena,
      rabat: s.rabat,
      akcijskiRabat: s.akcijskiRabat,
      prodajna: s.prodajna,
    });
    setTimeout(() => poljaRef.current.kolicina?.focus(), 0);
  };

  const ukloniStavku = (s: Stavka) => {
    setStavke((prev) => prev.filter((x) => x.kljuc !== s.kljuc));
    if (izmjenaKljuc === s.kljuc) ocistiUnos();
  };

  // Enter prelazi na sledeće polje, na zadnjem dodaje stavku
  const naEnter = (polje: keyof Unos) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const i = POLJA_UNOSA.indexOf(polje);
    const sledece = POLJA_UNOSA[i + 1];
    if (sledece) poljaRef.current[sledece]?.focus();
    else dodajStavku();
  };

  // Pregled fakturne cijene za stavku koja se unosi
  const fcUnosa = fakturnaCijena(
    uBroj(unos.cijena) || 0,
    uBroj(unos.rabat) || 0,
    uBroj(unos.akcijskiRabat) || 0,
  );

  // ── Troškovi ─────────────────────────────────────────────────────────
  const naKalkulaciji = new Set(stavke.map((s) => s.artikal.id));
  const troskoviBezArtikla = racuni.filter((r) =>
    r.stavke.some((t) => t.artikalId && !naKalkulaciji.has(t.artikalId)),
  );

  const sacuvajRacun = (r: RacunTroska) => {
    setRacuni((prev) =>
      prev.some((x) => x.kljuc === r.kljuc)
        ? prev.map((x) => (x.kljuc === r.kljuc ? r : x))
        : [...prev, r],
    );
    setTrosakModal(null);
  };

  // ── Zaključenje ──────────────────────────────────────────────────────
  const ponistiSve = () => {
    setDobavljac(null);
    setBrojFakture("");
    setDatumFakture(danas());
    setDatumKalkulacije(danas());
    setValutaRucno(false);
    setNapomena("");
    setStavke([]);
    setRacuni([]);
    ocistiUnos();
    setGreska("");
  };

  const provjeri = (): string | null => {
    if (!magacinId) return "Izaberite magacin.";
    if (!dobavljac) return "Izaberite dobavljača.";
    if (!brojFakture.trim()) return "Unesite broj fakture dobavljača.";
    if (!datumFakture || !datumKalkulacije || !datumValute)
      return "Unesite datum fakture, kalkulacije i valute.";
    if (datumValute < datumFakture) return "Datum valute ne može biti prije datuma fakture.";
    if (stavke.length === 0) return "Kalkulacija nema stavki.";
    if (troskoviBezArtikla.length > 0)
      return `Račun troška ${troskoviBezArtikla[0].brojRacuna} je vezan za artikal koji više nije na kalkulaciji – izmijenite račun.`;
    if (artikal) return "Stavka u unosu nije dodata – dodajte je ili poništite unos.";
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
        kalkulacija: { id: number; vrsta_kalkulacije: string; broj: number; godina: number };
      }>("/api/kalkulacije", {
        vrsta,
        magacinId: Number(magacinId),
        dobavljacId: dobavljac!.id,
        brojFakture: brojFakture.trim(),
        datumFakture,
        datumKalkulacije,
        datumValute,
        napomena: napomena.trim() || null,
        stavke: stavke.map((s) => ({
          artikalId: s.artikal.id,
          kolicina: zaServer(s.kolicina),
          cijena: zaServer(s.cijena),
          rabat: zaServer(s.rabat),
          akcijskiRabat: zaServer(s.akcijskiRabat),
          [jeVP ? "vpc" : "mpc"]: zaServer(s.prodajna),
        })),
        troskovi: racuni.map((rt) => ({
          partnerId: rt.partner.id,
          brojRacuna: rt.brojRacuna,
          datumRacuna: rt.datumRacuna,
          tipDokumentaKuf: rt.tipDokumentaKuf,
          stavke: rt.stavke.map((t) => ({
            vrstaTroskaId: Number(t.vrstaTroskaId),
            artikalId: t.artikalId,
            napomena: t.napomena.trim() || null,
            obracunPdv: t.obracunPdv,
            samoPdv: t.samoPdv,
            iznos: t.samoPdv ? "0" : zaServer(t.iznos),
            iznosPdv: t.obracunPdv === "bez" ? "0" : zaServer(t.iznosPdv),
          })),
        })),
      });
      const k = r.kalkulacija;
      setPotvrda(false);
      ponistiSve();
      setUspjeh(`Kalkulacija ${k.vrsta_kalkulacije} ${k.broj}/${k.godina} je zaključena.`);
      setOsvjeziArtikle((x) => x + 1);
    } catch (err) {
      setPotvrda(false);
      setGreska((err as Error).message);
    } finally {
      setCuvanje(false);
    }
  };

  const brojPolje = (polje: keyof Unos, sirina = "w-24") => (
    <input
      ref={(el) => (poljaRef.current[polje] = el)}
      className={`${inputKlasa} ${sirina} text-right`}
      inputMode="decimal"
      disabled={!artikal}
      value={unos[polje]}
      onChange={(e) => setUnos((u) => ({ ...u, [polje]: e.target.value }))}
      onKeyDown={naEnter(polje)}
    />
  );

  const marzaKlasa = (m: number | null) =>
    m === null ? "text-ink-muted" : m < 0 ? "text-danger font-medium" : "text-ink";

  return (
    <div className="space-y-5">
      {/* Naslov lijevo, magacin desno – oba poravnata uz vrh, 10px od tabova
          (main ima p-8 = 32px, pa -22px) */}
      <div className="-mt-[22px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-dark">
            Kalkulacija {jeVP ? "veleprodaje" : "maloprodaje"}
          </h1>
          <p className="text-sm text-ink-muted">
            {jeVP
              ? "Unosi se VPC bez PDV-a. Roba ulazi u veleprodajni magacin."
              : "Unosi se MPC sa PDV-om. Roba ulazi u maloprodajni magacin."}
          </p>
        </div>
        <div className="w-72">
          <Polje label="Magacin" obavezno>
            <select
              className={inputKlasa}
              value={magacinId}
              onChange={(e) => setMagacinId(e.target.value)}
            >
              <option value="">– izaberite –</option>
              {magacini.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sifra} – {m.naziv}
                </option>
              ))}
            </select>
          </Polje>
        </div>
      </div>

      <PorukaUspjeh tekst={uspjeh} />
      {sifarnici && magacini.length === 0 && (
        <PorukaGreska
          tekst={`Nema aktivnog ${jeVP ? "veleprodajnog" : "maloprodajnog"} magacina.`}
        />
      )}

      {/* Dobavljač i faktura – zeleni kad su popunjeni svi obavezni podaci */}
      <section
        className={`rounded-2xl border p-6 shadow-sm transition-colors duration-300 ${
          zaglavljeKompletno ? "border-ok/50 bg-ok/10" : "border-ink-line/60 bg-white"
        }`}
      >
        <Odjeljak naslov="Dobavljač i faktura">
          <div className="grid gap-3 md:grid-cols-6">
            <div className="md:col-span-2">
              <Polje
                label="Dobavljač"
                obavezno
                ucitava={dobavljaciUcitavanje || dobavljacPretraga}
              >
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <PretragaIzbor<Partner>
                      onUcitavanje={setDobavljacPretraga}
                      izabrano={dobavljac}
                      oznaka={(p) => `${p.sifra} – ${p.naziv}`}
                      ucitaj={(t) => ucitajPartnere(t)}
                      lokalno={(t) =>
                        filtriraj(dobavljaci, t, (p) => [
                          p.sifra,
                          p.naziv,
                          p.jib,
                          p.pdv_broj ?? null,
                          p.mjesto,
                        ])
                      }
                      prikaz={prikazPartnera}
                      onIzbor={izaberiDobavljaca}
                      placeholder="Pretraga po nazivu, šifri ili JIB-u"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIzborDobavljaca(true)}
                    title="Detaljan izbor dobavljača"
                    className="shrink-0 rounded-lg border border-ink-line px-2.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                  >
                    <UserSearch className="h-4 w-4" />
                  </button>
                </div>
              </Polje>
            </div>
            <Polje label="Broj fakture" obavezno>
              <input
                className={inputKlasa}
                maxLength={50}
                value={brojFakture}
                onChange={(e) => setBrojFakture(e.target.value)}
              />
            </Polje>
            <Polje label="Datum fakture" obavezno>
              <DatumPolje value={datumFakture} onChange={setDatumFakture} />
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
            <Polje label="Datum kalkulacije" obavezno>
              <DatumPolje value={datumKalkulacije} onChange={setDatumKalkulacije} />
            </Polje>
          </div>
          {/* Samo informativno – određuje se iz izabranog partnera */}
          <div
            className="mt-3 flex flex-wrap items-center gap-6 text-sm text-ink"
            title="Određuje se iz podataka partnera (država i PDV broj)"
          >
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={inoDobavljac}
                disabled
                readOnly
              />
              Ino dobavljač
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={uSistemuPdv}
                disabled
                readOnly
              />
              Dobavljač u sistemu PDV-a
            </label>
            {dobavljac ? (
              !pdvSeDuguje && (
                <span className="text-ink-muted">PDV se ne obračunava na ovoj fakturi.</span>
              )
            ) : (
              <span className="text-xs text-ink-muted">Popunjava se iz izabranog dobavljača.</span>
            )}
          </div>
        </Odjeljak>
      </section>

      {/* Stavke */}
      <section className="rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
        <Odjeljak naslov={izmjenaKljuc ? "Izmjena stavke" : "Stavke"}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[340px] flex-1">
              <Polje label="Artikal" ucitava={artikliUcitavanje || artikalPretraga}>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <PretragaIzbor<Artikal>
                      onUcitavanje={setArtikalPretraga}
                      izabrano={artikal}
                      oznaka={(a) => `${a.sifra} – ${a.naziv} (${a.jedinica_mjere})`}
                      ucitaj={ucitajArtikle}
                      lokalno={(t) => filtriraj(artikli, t, (a) => [a.sifra, a.naziv, a.barkod])}
                      prikaz={(a) => (
                        <div className="flex justify-between gap-3">
                          <span>
                            <span className="font-mono text-ink-muted">{a.sifra}</span> {a.naziv}
                          </span>
                          <span className="whitespace-nowrap text-ink-muted">
                            {a.jedinica_mjere} · {nazivProdajne}{" "}
                            {cijena(jeVP ? a.veleprodajna_cijena : a.maloprodajna_cijena)}
                          </span>
                        </div>
                      )}
                      onIzbor={izaberiArtikal}
                      placeholder="Pretraga po šifri, nazivu ili barkodu"
                      inputRef={artikalRef}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIzborArtikla(true)}
                    title="Detaljan izbor artikla"
                    className="shrink-0 rounded-lg border border-ink-line px-2.5 text-ink-muted hover:bg-brand-bg hover:text-brand"
                  >
                    <PackageSearch className="h-4 w-4" />
                  </button>
                </div>
              </Polje>
            </div>
            {/* Brojčana polja 5% uža nego ranije (96/112/80px) */}
            <Polje label="Količina">{brojPolje("kolicina", "w-[91px]")}</Polje>
            <Polje label="Cijena">{brojPolje("cijena", "w-[106px]")}</Polje>
            <Polje label="Rabat %">{brojPolje("rabat", "w-[76px]")}</Polje>
            <Polje label="Akc. rabat %">{brojPolje("akcijskiRabat", "w-[76px]")}</Polje>
            <Polje label={jeVP ? "VPC bez PDV" : "MPC sa PDV"}>
              {brojPolje("prodajna", "w-[106px]")}
            </Polje>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={dodajStavku}
                disabled={!artikal}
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
            <p className="mt-2 text-xs text-ink-muted">
              PDV {km(artikal.stopa_pdv)}% · zadnja nabavna {cijena(artikal.nabavna_cijena)} ·
              trenutna {nazivProdajne}{" "}
              {cijena(jeVP ? artikal.veleprodajna_cijena : artikal.maloprodajna_cijena)} · fakturna
              cijena sa rabatom <b className="text-ink">{cijena(fcUnosa)}</b>
            </p>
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
                  <th className={`${TH} text-right`}>Cijena</th>
                  <th className={`${TH} text-right`}>Rab. %</th>
                  <th className={`${TH} text-right`}>Akc. %</th>
                  <th className={`${TH} text-right`}>Fakturna</th>
                  <th className={`${TH} text-right`}>Trošak/jed</th>
                  <th className={`${TH} text-right`}>Nabavna</th>
                  <th className={`${TH} text-right`}>PDV %</th>
                  <th className={`${TH} text-right`}>{nazivProdajne}</th>
                  <th className={`${TH} text-right`}>Marža %</th>
                  <th className={`${TH} text-right`}>Nabavna vrij.</th>
                  <th className={`${TH} text-right`}>{jeVP ? "VP" : "MP"} vrij.</th>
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
                    <td className={`${TD} font-semibold`}>
                      <span className="font-mono font-normal text-ink-muted">
                        {r.stavka.artikal.sifra}
                      </span>{" "}
                      {r.stavka.artikal.naziv}
                    </td>
                    <td className={TD}>{r.stavka.artikal.jedinica_mjere}</td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>
                      {kol(r.kolicina)}
                    </td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>
                      {cijena(uBroj(r.stavka.cijena))}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(uBroj(r.stavka.rabat))}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {km(uBroj(r.stavka.akcijskiRabat))}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{cijena(r.fakturnaCijena)}</td>
                    <td className={`${TD} text-right tabular-nums text-ink-muted`}>
                      {cijena(r.troskoviPoJedinici)}
                    </td>
                    <td className={`${TD} text-right font-semibold tabular-nums`}>
                      {cijena(r.nabavnaCijena)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{km(r.stopa)}</td>
                    <td className={`${TD} text-right font-semibold tabular-nums text-brand`}>
                      {cijena(r.prodajna)}
                    </td>
                    <td className={`${TD} text-right tabular-nums ${marzaKlasa(r.marzaProcenat)}`}>
                      {r.marzaProcenat === null ? "–" : km(r.marzaProcenat)}
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{km(r.nabavnaVrijednost)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{km(r.prodajnaVrijednost)}</td>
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
                    <td colSpan={16} className="px-3 py-6 text-center text-ink-muted">
                      Još nema stavki. Izaberite artikal i unesite količinu i cijenu.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Odjeljak>
      </section>

      {/* Rekapitulacija */}
      <section className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-ink-line/60 bg-white p-6 shadow-sm">
          <Polje label="Napomena">
            <textarea
              className={inputKlasa}
              rows={3}
              maxLength={500}
              value={napomena}
              onChange={(e) => setNapomena(e.target.value)}
            />
          </Polje>

          {/* Zavisni troškovi – rijetko se koriste, pa samo dugme + kratka lista */}
          <div>
            <button
              type="button"
              onClick={() => setTrosakModal("novi")}
              disabled={stavke.length === 0}
              title={
                stavke.length === 0
                  ? "Prvo dodajte stavke kalkulacije"
                  : "Prevoz, carina, špedicija..."
              }
              className="flex items-center gap-2 rounded-lg border border-ink-line px-3 py-2 text-sm text-ink hover:bg-brand-bg disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Zavisni trošak
              {racuni.length > 0 && (
                <span className="rounded-full bg-brand px-1.5 text-xs font-medium text-white">
                  {racuni.length}
                </span>
              )}
            </button>

            {racuni.length > 0 && (
              <ul className="mt-2 divide-y divide-ink-line/60 rounded-lg border border-ink-line/60 text-sm">
                {racuni.map((r) => {
                  const z = zbirRacuna(r);
                  const neispravan = troskoviBezArtikla.includes(r);
                  return (
                    <li
                      key={r.kljuc}
                      className={`flex items-center gap-3 px-3 py-1.5 ${neispravan ? "bg-danger/10" : ""}`}
                      title={r.stavke
                        .map(
                          (t) =>
                            sifarnici?.vrsteTroskova.find((v) => String(v.id) === t.vrstaTroskaId)
                              ?.naziv ?? "",
                        )
                        .join(", ")}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {r.partner.naziv}
                        <span className="text-ink-muted"> · {r.brojRacuna}</span>
                      </span>
                      <span className="tabular-nums">{km(z.iznos)}</span>
                      <button
                        type="button"
                        onClick={() => setTrosakModal(r)}
                        className="rounded p-1 text-ink-muted hover:bg-brand-bg hover:text-brand"
                        title="Izmijeni"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRacuni((prev) => prev.filter((x) => x !== r))}
                        className="rounded p-1 text-ink-muted hover:bg-danger/10 hover:text-danger"
                        title="Ukloni"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-ink-line/60 bg-white shadow-sm">
          <h2 className="bg-brand-dark px-6 py-2.5 text-xs font-semibold uppercase tracking-wide text-white">
            Rekapitulacija
          </h2>
          <dl className="divide-y divide-ink-line/70 px-6 py-2 text-sm">
            <Red naziv="Fakturna vrijednost bez rabata" iznos={zbir.bezRabata} />
            <Red naziv="Rabat" iznos={zbir.rabat} />
            <Red naziv="Fakturna vrijednost (osnovica)" iznos={zbir.fakturna} />
            <Red naziv="PDV dobavljača" iznos={zbir.pdv} />
            <Red naziv="Zavisni troškovi (bez PDV)" iznos={zbir.troskovi} />
            <Red naziv="Za plaćanje dobavljaču" iznos={zbir.zaPlacanje} jako />
            {!jeVP && (
              <>
                <Red naziv="MP vrijednost bez PDV" iznos={zbir.prodajnaBezPdv} />
                <Red naziv="PDV u MP cijeni" iznos={zbir.pdvUMpc} />
                <Red naziv="MP vrijednost sa PDV" iznos={zbir.prodajna} jako />
              </>
            )}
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
          <CheckCircle2 className="h-4 w-4" /> Zaključi kalkulaciju
        </button>
      </div>

      {izborArtikla && (
        <ArtikalIzborModal
          artikli={artikli}
          jeVP={jeVP}
          naKalkulaciji={
            new Set(stavke.filter((s) => s.kljuc !== izmjenaKljuc).map((s) => s.artikal.id))
          }
          onIzbor={(a) => {
            setIzborArtikla(false);
            izaberiArtikal(a);
          }}
          onZatvori={() => setIzborArtikla(false)}
        />
      )}

      {izborDobavljaca && (
        <PartnerIzborModal
          naslov="Izbor dobavljača"
          partneri={dobavljaci}
          onIzbor={izaberiDobavljaca}
          onZatvori={() => setIzborDobavljaca(false)}
        />
      )}

      {trosakModal && sifarnici && (
        <TrosakModal
          racun={trosakModal === "novi" ? null : trosakModal}
          stavkeKalkulacije={stavke}
          vrsteTroskova={sifarnici.vrsteTroskova}
          standardnaStopa={Number(sifarnici.standardnaStopaPdv) || 0}
          datumPredlog={datumFakture}
          onSacuvaj={sacuvajRacun}
          onZatvori={() => setTrosakModal(null)}
        />
      )}

      {potvrda && (
        <Modal naslov="Zaključenje kalkulacije" onZatvori={() => !cuvanje && setPotvrda(false)} sirina="max-w-md">
          <p className="text-sm text-ink">
            Zaključiti {jeVP ? "VP" : "MP"} kalkulaciju za dobavljača{" "}
            <b>{dobavljac?.naziv}</b>, faktura <b>{brojFakture}</b>?
          </p>
          <dl className="mt-3 space-y-1 text-sm">
            <Red naziv="Stavki" tekst={String(stavke.length)} />
            <Red naziv="Nabavna vrijednost" iznos={zbir.nabavna} />
            <Red naziv={jeVP ? "VP vrijednost" : "MP vrijednost"} iznos={zbir.prodajna} />
          </dl>
          <p className="mt-3 text-sm text-ink-muted">
            Roba odmah ulazi na stanje i mijenjaju se cijene artikala. Kasnija ispravka je
            moguća samo stornom.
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

function Red({
  naziv,
  iznos,
  tekst,
  jako,
  oznaciMinus,
}: {
  naziv: string;
  iznos?: number;
  tekst?: string;
  jako?: boolean;
  oznaciMinus?: boolean;
}) {
  const minus = oznaciMinus && (iznos ?? 0) < 0;
  return (
    <div
      className={`flex justify-between gap-4 py-1.5 ${jako ? "font-semibold text-ink" : "text-ink"}`}
    >
      <dt className={jako ? "" : "text-ink-muted"}>{naziv}</dt>
      <dd className={`tabular-nums ${minus ? "text-danger" : ""}`}>
        {tekst ?? km(iznos ?? 0)}
      </dd>
    </div>
  );
}
