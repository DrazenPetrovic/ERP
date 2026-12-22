// Prazno = isti server (Vite proxy u razvoju, Express u produkciji)
const API_URL = import.meta.env.VITE_API_URL || "";

export interface User {
  username: string;
  imeKorisnika: string;
  nazivKlijenta: string;
  uloga: string;
  imaVeleprodaju?: boolean;
  imaMaloprodaju?: boolean;
  imaServis?: boolean;
}

type SignInResult =
  | { data: User; error: null }
  | { data: null; error: Error };

export const signIn = async (
  username: string,
  password: string,
): Promise<SignInResult> => {
  try {
    const response = await fetch(`${API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username, password }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      // Bez poruke od backenda = backend ne radi (npr. Vite proxy vrati 500/502)
      const fallback =
        response.status >= 500
          ? "Server nije dostupan. Provjerite da li je backend pokrenut."
          : "Pogrešno korisničko ime ili lozinka";
      return { data: null, error: new Error(data.message || fallback) };
    }
    return { data: data.user as User, error: null };
  } catch {
    return {
      data: null,
      error: new Error("Server nije dostupan. Provjerite internet vezu."),
    };
  }
};

export const signOut = async () => {
  try {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
  } catch (error) {
    console.error("Greška pri odjavi:", error);
  }
};

export const verifyAuth = async (): Promise<User | null> => {
  try {
    const response = await fetch(`${API_URL}/api/auth/verify`, {
      credentials: "include",
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.authenticated ? (data.user as User) : null;
  } catch {
    return null;
  }
};
