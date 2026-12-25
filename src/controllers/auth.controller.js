import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import * as AuthService from "../services/auth.service.js";
import { zagrijKlijenta } from "../services/db.service.js";
import { recordFailedLogin, clearFailedLogins } from "../middleware/loginLimiter.js";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax",
  path: env.BASE_PATH,
};

export const login = async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      message: "Korisničko ime i lozinka su obavezni",
    });
  }

  let result;
  try {
    result = await AuthService.login(username, password, {
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
  } catch (dbError) {
    console.error("Greška baze pri prijavi:", dbError.code || dbError.message);
    return res.status(503).json({
      success: false,
      message: "Baza podataka nije dostupna. Kontaktirajte administratora.",
    });
  }

  if (!result.success && result.reason === "pretplata") {
    return res.status(403).json({
      success: false,
      message: "Pretplata vaše firme je istekla. Kontaktirajte administratora.",
    });
  }

  if (!result.success) {
    recordFailedLogin(req);
    return res.status(401).json({
      success: false,
      message: "Pogrešno korisničko ime ili lozinka",
    });
  }

  clearFailedLogins(req);
  // Veza na bazu klijenta se otvara dok se prikazuje animacija nakon prijave
  zagrijKlijenta(jwt.decode(result.token)?.bazaKlijenta);
  res.cookie("authToken", result.token, {
    ...COOKIE_OPTIONS,
    maxAge: 8 * 60 * 60 * 1000,
  });
  return res.json({ success: true, user: result.user });
};

export const verify = (req, res) => {
  try {
    const token = req.cookies.authToken;
    if (!token) return res.status(401).json({ authenticated: false });

    const u = jwt.verify(token, env.JWT_SECRET);
    zagrijKlijenta(u.bazaKlijenta);
    return res.json({
      authenticated: true,
      user: {
        username: u.username,
        imeKorisnika: u.imeKorisnika,
        nazivKlijenta: u.nazivKlijenta,
        uloga: u.uloga,
        // Stari tokeni (prije master 005) nemaju ove podatke – tada je sve uključeno
        imaVeleprodaju: u.imaVeleprodaju !== false,
        imaMaloprodaju: u.imaMaloprodaju !== false,
        // Servis je uključen samo kad je izričito upisan u token (master 006)
        imaServis: u.imaServis === true,
      },
    });
  } catch {
    return res.status(401).json({ authenticated: false });
  }
};

export const logout = (_req, res) => {
  res.clearCookie("authToken", COOKIE_OPTIONS);
  return res.json({ success: true });
};
