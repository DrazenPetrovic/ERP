import { useState } from "react";
import { LogOut } from "lucide-react";
import { BRAND } from "../config/brand";
import type { StranicaKey } from "../config/meni";
import type { User } from "../utils/auth";
import { Logo } from "./Logo";
import { Meni } from "./Meni";
import { ArtikliUnos } from "./artikli/ArtikliUnos";
import { ArtikliPregled } from "./artikli/ArtikliPregled";
import { PartneriUnos } from "./partneri/PartneriUnos";
import { PartneriPregled } from "./partneri/PartneriPregled";

interface PocetnaProps {
  user: User;
  onLogout: () => void;
}

const prikaziStranicu = (key: StranicaKey) => {
  switch (key) {
    case "artikli_unos":
      return <ArtikliUnos />;
    case "artikli_pregled":
      return <ArtikliPregled />;
    case "partneri_unos":
      return <PartneriUnos />;
    case "partneri_pregled":
      return <PartneriPregled />;
    default:
      return (
        <div className="rounded-2xl border border-ink-line/60 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold text-brand-dark">Početna</h1>
          <p className="mt-2 text-ink-muted">Izaberite stavku iz menija.</p>
        </div>
      );
  }
};

// Glavni raspored: meni lijevo, zaglavlje gore, izabrana stranica u sredini
export function Pocetna({ user, onLogout }: PocetnaProps) {
  const [stranica, setStranica] = useState<StranicaKey>("pocetna");

  return (
    <div className="flex min-h-screen bg-brand-bg">
      <aside className="w-60 shrink-0 bg-brand-dark">
        <div className="flex items-center gap-3 px-5 py-4">
          <Logo size={32} />
          <span className="text-lg font-bold tracking-[0.25em] text-white">{BRAND.name}</span>
        </div>
        <Meni aktivna={stranica} onIzbor={setStranica} />
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-ink-line/60 bg-white px-6 py-3">
          <span className="text-sm text-ink-muted">{user.nazivKlijenta}</span>
          <div className="flex items-center gap-4">
            <span className="text-sm text-ink">{user.imeKorisnika}</span>
            <button
              onClick={onLogout}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-brand-bg"
            >
              <LogOut className="h-4 w-4" />
              Odjava
            </button>
          </div>
        </header>

        <main className="flex flex-1 flex-col p-8">{prikaziStranicu(stranica)}</main>
      </div>
    </div>
  );
}
