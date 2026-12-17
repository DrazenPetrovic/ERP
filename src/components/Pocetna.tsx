import { useMemo, useState } from "react";
import { LogOut, X } from "lucide-react";
import { BRAND } from "../config/brand";
import { meniZaKlijenta, nazivStranice, type StranicaKey } from "../config/meni";
import type { User } from "../utils/auth";
import { Logo } from "./Logo";
import { Meni } from "./Meni";
import { ArtikliUnos } from "./artikli/ArtikliUnos";
import { ArtikliPregled } from "./artikli/ArtikliPregled";
import { GrupeArtikalaPregled } from "./artikli/GrupeArtikalaPregled";
import { PartneriUnos } from "./partneri/PartneriUnos";
import { PartneriPregled } from "./partneri/PartneriPregled";
import { KarticePartneraPregled } from "./partneri/KarticePartneraPregled";
import { KalkulacijeUnos } from "./kalkulacije/KalkulacijeUnos";
import { KalkulacijePregled } from "./kalkulacije/KalkulacijePregled";
import { KarticeArtikalaPregled } from "./artikli/KarticeArtikalaPregled";
import { PocetnaStanjaPregled } from "./pocetnaStanja/PocetnaStanjaPregled";
import { RacuniUnos } from "./racuni/RacuniUnos";
import { RacuniPregled } from "./racuni/RacuniPregled";
import { ZalihePregled } from "./magacini/ZalihePregled";
import { TransferiUnos } from "./transferi/TransferiUnos";
import { TransferiPregled } from "./transferi/TransferiPregled";
import { NivelacijePregled } from "./nivelacije/NivelacijePregled";

interface PocetnaProps {
  user: User;
  onLogout: () => void;
}

interface Tab {
  id: number;
  key: StranicaKey;
}

const MAX_TABOVA = 10;
let sljedeciId = 2;

const prikaziStranicu = (key: StranicaKey, imaVP: boolean, imaMP: boolean) => {
  switch (key) {
    case "kalkulacije_vp_unos":
      return <KalkulacijeUnos vrsta="VP" />;
    case "kalkulacije_mp_unos":
      return <KalkulacijeUnos vrsta="MP" />;
    case "kalkulacije_pregled":
      return <KalkulacijePregled imaVP={imaVP} imaMP={imaMP} />;
    case "transferi_unos":
      return <TransferiUnos />;
    case "transferi_pregled":
      return <TransferiPregled />;
    case "nivelacije_pregled":
      return <NivelacijePregled />;
    case "racuni_vp_unos":
      return <RacuniUnos vrsta="VP" />;
    case "racuni_mp_unos":
      return <RacuniUnos vrsta="MP" />;
    case "racuni_pregled":
      return <RacuniPregled imaVP={imaVP} imaMP={imaMP} />;
    case "racuni_storno":
      return <RacuniPregled imaVP={imaVP} imaMP={imaMP} zaStorno />;
    case "zalihe_pregled":
      return <ZalihePregled imaVP={imaVP} imaMP={imaMP} />;
    case "kartice_artikala_pregled":
      return <KarticeArtikalaPregled />;
    case "kartice_partnera_pregled":
      return <KarticePartneraPregled />;
    case "pocetna_stanja_pregled":
      return <PocetnaStanjaPregled />;
    case "artikli_unos":
      return <ArtikliUnos />;
    case "artikli_pregled":
      return <ArtikliPregled />;
    case "grupe_artikala_pregled":
      return <GrupeArtikalaPregled />;
    case "partneri_unos":
      return <PartneriUnos />;
    case "partneri_pregled":
      return <PartneriPregled />;
    default:
      return (
        <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold text-brand-dark">Početna</h1>
          <p className="mt-2 text-ink-muted">Izaberite stavku iz menija.</p>
          <p className="mt-4 text-sm text-ink-muted">
            Za otvaranje u novom tabu: Ctrl + klik, srednji klik ili ikona{" "}
            <span className="font-semibold">+</span> pored stavke menija.
          </p>
        </div>
      );
  }
};

// Glavni raspored: meni lijevo, zaglavlje i tabovi gore, stranice u sredini.
// Svi otvoreni tabovi ostaju u memoriji (sakriveni), pa se unos ne gubi
// kad se pređe na drugi tab.
export function Pocetna({ user, onLogout }: PocetnaProps) {
  const [tabovi, setTabovi] = useState<Tab[]>([{ id: 1, key: "pocetna" }]);
  const [aktivniId, setAktivniId] = useState(1);
  const imaVP = user.imaVeleprodaju !== false;
  const imaMP = user.imaMaloprodaju !== false;
  const meni = useMemo(() => meniZaKlijenta(imaVP, imaMP), [imaVP, imaMP]);

  const aktivni = tabovi.find((t) => t.id === aktivniId) ?? tabovi[0];

  // Običan klik: ako je stranica već otvorena – pređi na nju, inače je
  // otvori u trenutnom tabu. noviTab: uvijek novi tab (do MAX_TABOVA).
  const otvori = (key: StranicaKey, noviTab: boolean) => {
    if (!noviTab) {
      const postojeci = tabovi.find((t) => t.key === key);
      if (postojeci) {
        setAktivniId(postojeci.id);
        return;
      }
    }
    const id = sljedeciId++;
    if (noviTab && tabovi.length < MAX_TABOVA) {
      setTabovi((prev) => [...prev, { id, key }]);
    } else {
      // Novi id = stranica se učitava ispočetka
      setTabovi((prev) => prev.map((t) => (t.id === aktivni.id ? { id, key } : t)));
    }
    setAktivniId(id);
  };

  const zatvori = (id: number) => {
    const i = tabovi.findIndex((t) => t.id === id);
    const ostali = tabovi.filter((t) => t.id !== id);
    if (ostali.length === 0) {
      const novi = sljedeciId++;
      setTabovi([{ id: novi, key: "pocetna" }]);
      setAktivniId(novi);
      return;
    }
    setTabovi(ostali);
    if (id === aktivniId) setAktivniId(ostali[Math.min(i, ostali.length - 1)].id);
  };

  const mozeZatvoriti = tabovi.length > 1 || aktivni.key !== "pocetna";

  return (
    <div className="flex min-h-screen bg-brand-bg">
      {/* Meni lijevo: logo gore, firma/korisnik/odjava na dnu; ostaje na mjestu pri skrolovanju */}
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-brand-dark">
        <div className="flex items-center gap-3 px-5 py-4">
          <Logo size={32} />
          <span className="text-lg font-bold tracking-[0.25em] text-white">{BRAND.name}</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          <Meni stavke={meni} aktivna={aktivni.key} onIzbor={otvori} />
        </div>
        <div className="border-t border-white/15 p-3">
          <div className="px-3 pb-2">
            <div className="truncate text-sm font-medium text-white" title={user.imeKorisnika}>
              {user.imeKorisnika}
            </div>
            <div className="truncate text-xs text-white/60" title={user.nazivKlijenta}>
              {user.nazivKlijenta}
            </div>
          </div>
          <button
            onClick={onLogout}
            className="flex w-full items-center gap-3 rounded-lg bg-danger/70 px-3 py-2 text-left text-sm font-medium text-white transition-colors hover:bg-danger"
          >
            <LogOut className="h-4 w-4" />
            Odjava
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Tabovi */}
        <div className="flex gap-1 overflow-x-auto border-b border-ink-line/60 bg-white px-4 pt-2">
          {tabovi.map((t) => {
            const jeAktivan = t.id === aktivni.id;
            return (
              <div
                key={t.id}
                onClick={() => setAktivniId(t.id)}
                onAuxClick={(e) => {
                  // srednji klik zatvara tab, kao u pregledniku
                  if (e.button === 1 && mozeZatvoriti) {
                    e.preventDefault();
                    zatvori(t.id);
                  }
                }}
                className={`group flex shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 px-3 py-1.5 text-sm ${
                  jeAktivan
                    ? "border-brand bg-brand font-medium text-white"
                    : "border-transparent text-ink-muted hover:bg-brand-bg/60 hover:text-ink"
                }`}
              >
                <span className="max-w-[180px] truncate">{nazivStranice(t.key)}</span>
                {mozeZatvoriti && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      zatvori(t.id);
                    }}
                    title="Zatvori tab"
                    className={`rounded p-0.5 ${
                      jeAktivan
                        ? "text-white/80 hover:bg-white/20 hover:text-white"
                        : "text-ink-muted hover:bg-danger/10 hover:text-danger"
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {tabovi.map((t) => (
          <main
            key={t.id}
            className={t.id === aktivni.id ? "flex flex-1 flex-col p-8" : "hidden"}
          >
            {prikaziStranicu(t.key, imaVP, imaMP)}
          </main>
        ))}
      </div>
    </div>
  );
}
