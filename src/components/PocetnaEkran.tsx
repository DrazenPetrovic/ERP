import { useEffect, useState } from "react";
import { BRAND } from "../config/brand";
import { Logo } from "./Logo";

const DANI = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
const dvije = (n: number) => String(n).padStart(2, "0");

// Početni ekran: slika se proteže cijelom visinom prostora za stranice
// (flex-1), pa su gornja i donja margina iste (p-8 iz <main>).
// Tamna pozadina kao uvodna animacija, znak aplikacije, datum i sat.
export function PocetnaEkran() {
  const [sada, setSada] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setSada(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const datum = `${dvije(sada.getDate())}.${dvije(sada.getMonth() + 1)}.${sada.getFullYear()}`;
  const vrijeme = `${dvije(sada.getHours())}:${dvije(sada.getMinutes())}:${dvije(sada.getSeconds())}`;

  return (
    <div className="intro-bg relative flex flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl px-8 py-12 text-center shadow-sm">
      <div className="intro-grid absolute inset-0" />
      <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full border-[32px] border-white/5" />
      <div className="absolute -bottom-36 -right-24 h-[28rem] w-[28rem] rounded-full border-[40px] border-brand/20" />

      <div className="relative">
        <Logo size={160} animated className="mx-auto" />
        <div className="mt-4 text-6xl font-bold tracking-[0.35em] text-white">{BRAND.name}</div>
        <div className="mt-2 text-sm uppercase tracking-[0.3em] text-white/60">{BRAND.tagline}</div>

        <div className="fade-in mt-12" style={{ animationDelay: "0.8s" }}>
          <div className="text-5xl font-light tabular-nums tracking-wider text-white">{vrijeme}</div>
          <div className="mt-2 text-lg text-white/70">
            {DANI[sada.getDay()]}, {datum}
          </div>
        </div>
      </div>
    </div>
  );
}
