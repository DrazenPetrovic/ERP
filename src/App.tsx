import { useCallback, useEffect, useState } from "react";
import { IntroSplash } from "./components/IntroSplash";
import { LoginPanel } from "./components/LoginPanel";
import { Pocetna } from "./components/Pocetna";
import { signOut, verifyAuth, type User } from "./utils/auth";

// Uvod se prikazuje jednom po sesiji preglednika (ne na svakom osvježavanju)
const INTRO_KEY = "okvir_intro_prikazan";

function App() {
  const [showIntro, setShowIntro] = useState(
    () => sessionStorage.getItem(INTRO_KEY) !== "1",
  );
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  // Provjera sesije teče paralelno sa uvodnom animacijom
  useEffect(() => {
    verifyAuth().then((u) => {
      setUser(u);
      setChecking(false);
    });
  }, []);

  const finishIntro = useCallback(() => {
    sessionStorage.setItem(INTRO_KEY, "1");
    setShowIntro(false);
  }, []);

  const handleLogout = async () => {
    await signOut();
    setUser(null);
  };

  if (showIntro) return <IntroSplash onFinish={finishIntro} />;
  if (checking) return <div className="min-h-screen bg-brand-bg" />;
  if (!user) return <LoginPanel onLoginSuccess={setUser} />;
  return <Pocetna user={user} onLogout={handleLogout} />;
}

export default App;
