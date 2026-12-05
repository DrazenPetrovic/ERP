// Zajedničke provjere ulaznih podataka za kontrolere
import { isPorukaZaKorisnika } from "../services/db.service.js";

// Tekst skraćen na max; prazno = null
export const tekst = (v, max) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

// Pozitivan cijeli broj (id) ili null
export const id = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Prihvata i decimalni zarez; vraća string da se ne izgubi preciznost
export const broj = (v) => String(v ?? "").trim().replace(",", ".");

export const KOLICINA_REGEX = /^\d{1,12}(\.\d{1,3})?$/; // DECIMAL(15,3)
export const IZNOS_REGEX = /^\d{1,13}(\.\d{1,2})?$/; // DECIMAL(15,2)
export const PROCENAT_REGEX = /^\d{1,3}(\.\d{1,2})?$/; // DECIMAL(5,2)

// Najviše redova u pregledima; uzima se jedan više da se zna ima li još
export const PREGLED_LIMIT = 500;

// Greška iz procedure ide korisniku (400), ostalo je greška servera
export const posaljiGresku = (res, err, kontekst) => {
  if (isPorukaZaKorisnika(err)) {
    return res.status(400).json({ message: err.sqlMessage || err.message });
  }
  if (err.status) return res.status(err.status).json({ message: err.message });
  console.error(`Greška (${kontekst}):`, err.code || err.message);
  return res.status(500).json({ message: "Greška na serveru. Pokušajte ponovo." });
};
