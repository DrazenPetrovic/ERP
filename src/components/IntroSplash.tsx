import { useCallback, useEffect, useState } from "react";
import { BRAND } from "../config/brand";
import { Logo } from "./Logo";

interface IntroSplashProps {
  onFinish: () => void;
}

const SHOW_MS = 3000; // koliko traje animacija
const EXIT_MS = 500; // trajanje nestajanja

export function IntroSplash({ onFinish }: IntroSplashProps) {
  const [exiting, setExiting] = useState(false);

  const finish = useCallback(() => setExiting(true), []);

  useEffect(() => {
    const t = setTimeout(finish, SHOW_MS);
    return () => clearTimeout(t);
  }, [finish]);

  useEffect(() => {
    if (!exiting) return;
    const t = setTimeout(onFinish, EXIT_MS);
    return () => clearTimeout(t);
  }, [exiting, onFinish]);

  // Klik ili bilo koji taster preskače uvod
  useEffect(() => {
    window.addEventListener("keydown", finish);
    return () => window.removeEventListener("keydown", finish);
  }, [finish]);

  return (
    <div
      onClick={finish}
      className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden intro-bg cursor-pointer select-none ${
        exiting ? "intro-exit" : ""
      }`}
    >
      <div className="absolute inset-0 intro-grid" />

      <div className="relative flex flex-col items-center text-white">
        <Logo size={120} animated />

        <h1 className="mt-6 text-5xl md:text-6xl font-bold tracking-[0.3em] pl-[0.3em]">
          {BRAND.name.split("").map((ch, i) => (
            <span
              key={i}
              className="intro-letter"
              style={{ animationDelay: `${1.1 + i * 0.08}s` }}
            >
              {ch}
            </span>
          ))}
        </h1>

        <p
          className="mt-3 text-sm md:text-base uppercase tracking-[0.35em] text-white/70 fade-in"
          style={{ animationDelay: "1.7s" }}
        >
          {BRAND.tagline}
        </p>

        <div className="mt-10 h-1 w-56 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-full rounded-full bg-gradient-to-r from-brand to-ok intro-progress" />
        </div>
      </div>

      <p
        className="absolute bottom-6 text-xs text-white/40 fade-in"
        style={{ animationDelay: "1.5s" }}
      >
        Kliknite ili pritisnite bilo koji taster za preskakanje
      </p>
    </div>
  );
}
