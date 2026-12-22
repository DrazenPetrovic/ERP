import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { withMaster } from "./db.service.js";

const DUMMY_HASH = bcrypt.hashSync("nepostojeci-korisnik", 10);

const signToken =(payload) =>
  jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });

const buildResult = (user) => ({
  success: true,
  token: signToken(user),
  user: {
    username: user.username,
    imeKorisnika: user.imeKorisnika,
    nazivKlijenta: user.nazivKlijenta,
    uloga: user.uloga,
    imaVeleprodaju: user.imaVeleprodaju,
    imaMaloprodaju: user.imaMaloprodaju,
    imaServis: user.imaServis,
  },
});

// Privremena prijava dok master baza ne postoji (samo u razvoju)
const tryDevLogin = (username, password) => {
  if (!env.DEV_LOGIN_USER || !env.DEV_LOGIN_PASSWORD) return null;
  if (username !== env.DEV_LOGIN_USER || password !== env.DEV_LOGIN_PASSWORD) {
    return null;
  }
  return buildResult({
    korisnikId: 0,
    klijentId: 0,
    username,
    imeKorisnika: "Razvojni korisnik",
    nazivKlijenta: "Demo klijent",
    bazaKlijenta: null,
    uloga: "admin",
    imaVeleprodaju: true,
    imaMaloprodaju: true,
    imaServis: true,
  });
};

/**
 * Prijava preko master baze. Očekivane tabele (kreiraju se u sledećem koraku):
 *   klijenti(id, naziv, naziv_baze, aktivan)
 *   korisnici(id, klijent_id, korisnicko_ime, ime_prezime, lozinka_hash, uloga, aktivan)
 * Lozinke se čuvaju ISKLJUČIVO kao bcrypt hash.
 */
// Log prijave ne smije oboriti samu prijavu ako upis ne uspije
const logPrijave = async (conn, korisnikId, username, meta, uspjesno) => {
  try {
    await conn.execute(
      `INSERT INTO prijave_log (korisnik_id, korisnicko_ime, ip_adresa, user_agent, uspjesno)
       VALUES (?, ?, ?, ?, ?)`,
      [
        korisnikId,
        username.slice(0, 50),
        meta.ip?.slice(0, 45) ?? null,
        meta.userAgent?.slice(0, 255) ?? null,
        uspjesno ? 1 : 0,
      ],
    );
  } catch (err) {
    console.error("Greška pri upisu u prijave_log:", err.code || err.message);
  }
};

/**
 * @param {string} username
 * @param {string} password
 * @param {{ ip?: string, userAgent?: string }} meta
 * @returns {Promise<{success: true, token: string, user: object} | {success: false, reason?: string}>}
 */
export const login = async (username, password, meta = {}) => {
  const dev = tryDevLogin(username, password);
  if (dev) return dev;

  return withMaster(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT k.id, k.klijent_id, k.korisnicko_ime, k.ime_prezime, k.lozinka_hash,
              k.uloga, kl.naziv AS naziv_klijenta, kl.naziv_baze,
              kl.ima_veleprodaju, kl.ima_maloprodaju, kl.ima_servis,
              (kl.pretplata_do IS NOT NULL AND kl.pretplata_do < CURDATE()) AS pretplata_istekla
         FROM korisnici k
         JOIN klijenti kl ON kl.id = k.klijent_id
        WHERE k.korisnicko_ime = ? AND k.aktivan = 1 AND kl.aktivan = 1
        LIMIT 1`,
      [username],
    );

    const row = rows[0];
    // Uvijek radimo bcrypt poređenje da vrijeme odgovora ne otkriva da li korisnik postoji
    const hash = row?.lozinka_hash || DUMMY_HASH;
    const ok = await bcrypt.compare(password, hash);

    if (!row || !ok) {
      await logPrijave(conn, row?.id ?? null, username, meta, false);
      return { success: false };
    }

    if (Number(row.pretplata_istekla) === 1) {
      await logPrijave(conn, row.id, username, meta, false);
      return { success: false, reason: "pretplata" };
    }

    await logPrijave(conn, row.id, username, meta, true);
    await conn.execute("UPDATE korisnici SET zadnja_prijava = NOW() WHERE id = ?", [row.id]);

    return buildResult({
      korisnikId: row.id,
      klijentId: row.klijent_id,
      username: row.korisnicko_ime,
      imeKorisnika: row.ime_prezime,
      nazivKlijenta: row.naziv_klijenta,
      bazaKlijenta: row.naziv_baze,
      uloga: row.uloga,
      imaVeleprodaju: Number(row.ima_veleprodaju) === 1,
      imaMaloprodaju: Number(row.ima_maloprodaju) === 1,
      imaServis: Number(row.ima_servis) === 1,
    });
  });
};
