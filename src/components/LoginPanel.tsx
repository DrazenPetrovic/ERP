import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  User as UserIcon,
  BarChart3,
  Boxes,
  FileText,
} from "lucide-react";
import { BRAND } from "../config/brand";
import { signIn, type User } from "../utils/auth";
import { Logo } from "./Logo";

interface LoginPanelProps {
  onLoginSuccess: (user: User) => void;
}

const FEATURES = [
  { icon: FileText, text: "Fakture, ponude i otpremnice" },
  { icon: Boxes, text: "Magacin i zalihe u realnom vremenu" },
  { icon: BarChart3, text: "Izvještaji i pregled poslovanja" },
];

export function LoginPanel({ onLoginSuccess }: LoginPanelProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [shakeKey, setShakeKey] = useState(0);
  const [loggedUser, setLoggedUser] = useState<User | null>(null);

  // Kratka potvrda "Dobrodošli" pa ulaz u aplikaciju
  useEffect(() => {
    if (!loggedUser) return;
    const t = setTimeout(() => onLoginSuccess(loggedUser), 1200);
    return () => clearTimeout(t);
  }, [loggedUser, onLoginSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);

    const { data, error: signInError } = await signIn(username.trim(), password);
    setLoading(false);

    if (signInError) {
      setError(signInError.message);
      setShakeKey((k) => k + 1);
      return;
    }
    setLoggedUser(data);
  };

  const checkCaps = (e: React.KeyboardEvent) =>
    setCapsLock(e.getModifierState?.("CapsLock") ?? false);

  return (
    <div className="min-h-screen flex bg-brand-bg">
      {/* Lijeva strana – samo na većim ekranima */}
      <aside className="hidden lg:flex lg:w-[45%] xl:w-1/2 relative overflow-hidden intro-bg text-white">
        <div className="absolute inset-0 intro-grid opacity-60" />
        <div className="relative flex flex-col justify-between p-12 xl:p-16 w-full login-enter">
          <div className="flex items-center gap-3">
            <Logo size={48} />
            <span className="text-2xl font-bold tracking-[0.25em]">{BRAND.name}</span>
          </div>

          <div>
            <h2 className="text-4xl xl:text-5xl font-semibold leading-tight">
              {BRAND.description}
            </h2>
            <ul className="mt-10 space-y-4">
              {FEATURES.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-4 text-white/85">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                    <Icon className="h-5 w-5" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          <p className="text-sm text-white/50">
            © {new Date().getFullYear()} {BRAND.name} · {BRAND.tagline}
          </p>
        </div>
      </aside>

      {/* Forma */}
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md login-enter" style={{ animationDelay: "0.1s" }}>
          <div className="flex flex-col items-center mb-8 lg:hidden">
            <div className="rounded-2xl bg-brand-dark p-3 shadow-lg">
              <Logo size={56} />
            </div>
            <span className="mt-3 text-2xl font-bold tracking-[0.25em] text-brand-dark">
              {BRAND.name}
            </span>
          </div>

          <div
            key={shakeKey}
            className={`bg-white rounded-2xl shadow-xl border border-ink-line/60 p-8 md:p-10 ${
              shakeKey ? "shake" : ""
            }`}
          >
            {loggedUser ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="mx-auto h-14 w-14 text-ok" />
                <p className="mt-4 text-xl font-semibold text-brand-dark">Dobrodošli</p>
                <p className="mt-1 text-ink-muted">{loggedUser.imeKorisnika}</p>
                <Loader2 className="mx-auto mt-6 h-5 w-5 animate-spin text-brand" />
              </div>
            ) : (
              <>
                <h1 className="text-2xl font-semibold text-brand-dark">Prijava</h1>
                <p className="mt-1 text-sm text-ink-muted">
                  Unesite podatke koje ste dobili od administratora.
                </p>

                <form onSubmit={handleSubmit} className="mt-8 space-y-5" autoComplete="on">
                  <div>
                    <label htmlFor="username" className="block text-sm font-medium mb-2">
                      Korisničko ime
                    </label>
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
                      <input
                        id="username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoFocus
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="npr. marko.markovic"
                        className="w-full rounded-xl border border-ink-line bg-white py-3 pl-11 pr-4 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 placeholder:text-ink-muted/60"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="password" className="block text-sm font-medium mb-2">
                      Lozinka
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onKeyUp={checkCaps}
                        onKeyDown={checkCaps}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-ink-line bg-white py-3 pl-11 pr-12 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 placeholder:text-ink-muted/60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-ink-muted hover:text-brand-dark"
                        aria-label={showPassword ? "Sakrij lozinku" : "Prikaži lozinku"}
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    {capsLock && (
                      <p className="mt-2 text-xs text-ink-muted">Uključen je Caps Lock.</p>
                    )}
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3.5 font-semibold text-white shadow-lg shadow-brand/25 transition hover:bg-brand/90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading && <Loader2 className="h-5 w-5 animate-spin" />}
                    {loading ? "Prijava u toku..." : "Prijavi se"}
                  </button>
                </form>

                <p className="mt-8 text-center text-xs text-ink-muted">
                  Zaboravili ste lozinku? Obratite se administratoru.
                </p>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
