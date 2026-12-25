// Isti server (Vite proxy u razvoju, Express u produkciji). Kad aplikacija
// radi na pod-putanji (BASE_PATH, npr. /extramobil), zahtjevi idu na
// /extramobil/api/... – BASE_URL je "/" ili "/extramobil/".
export const API_URL = (import.meta.env.VITE_API_URL || import.meta.env.BASE_URL).replace(/\/+$/, "");

// Poziv backenda sa cookie-jem za prijavu. Greška nosi poruku sa servera.
const request = async <T>(url: string, init?: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${url}`, {
      credentials: "include",
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new Error("Server nije dostupan. Provjerite internet vezu.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.message ||
        (response.status === 401
          ? "Sesija je istekla. Prijavite se ponovo."
          : "Greška na serveru. Pokušajte ponovo."),
    );
  }
  return data as T;
};

export const apiGet = <T>(url: string) => request<T>(url);

export const apiPost = <T>(url: string, body: unknown) =>
  request<T>(url, { method: "POST", body: JSON.stringify(body) });

export const apiPut = <T>(url: string, body: unknown) =>
  request<T>(url, { method: "PUT", body: JSON.stringify(body) });

export const apiDelete = <T>(url: string) => request<T>(url, { method: "DELETE" });
