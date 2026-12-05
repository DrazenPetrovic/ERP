import mysql from "mysql2/promise";
import { dbConfig } from "../config/db.js";

const POOL_OPTIONS = {
  waitForConnections: true,
  queueLimit: 0,
  // Datumi se vraćaju kao string iz baze, bez pomjeranja vremenske zone
  dateStrings: true,
};

const masterPool = mysql.createPool({ ...dbConfig, ...POOL_OPTIONS, connectionLimit: 10 });

// Uzme konekciju na master bazu iz pool-a i vrati je nazad kad završi
export const withMaster = async (fn) => {
  const connection = await masterPool.getConnection();
  try {
    return await fn(connection);
  } finally {
    connection.release();
  }
};

// ── Baze klijenata ───────────────────────────────────────────────────
// Jedan pool po bazi klijenta. Ime baze dolazi iz JWT-a (upisano pri prijavi
// iz okvir_master), a ime baze ne može biti parametar upita – zato stroga provjera.
const NAZIV_BAZE_REGEX = /^okvir_k\d{4}$/;
const klijentPools = new Map();

const getKlijentPool = (bazaKlijenta) => {
  if (!NAZIV_BAZE_REGEX.test(bazaKlijenta || "")) {
    throw Object.assign(new Error("Korisnik nema dodijeljenu bazu klijenta."), {
      status: 403,
    });
  }
  let pool = klijentPools.get(bazaKlijenta);
  if (!pool) {
    pool = mysql.createPool({
      ...dbConfig,
      ...POOL_OPTIONS,
      database: bazaKlijenta,
      connectionLimit: 5,
    });
    // Svi DATETIME u bazi su u UTC (CLAUDE.md, pravilo 6)
    pool.on("connection", (conn) => {
      conn.query("SET time_zone = '+00:00'");
    });
    klijentPools.set(bazaKlijenta, pool);
  }
  return pool;
};

// Uzme konekciju na bazu klijenta prijavljenog korisnika
export const withKlijent = async (bazaKlijenta, fn) => {
  const connection = await getKlijentPool(bazaKlijenta).getConnection();
  try {
    return await fn(connection);
  } finally {
    connection.release();
  }
};

// Poziva proceduru i vraća prvi skup redova (CALL vraća [redovi, OkPacket])
export const callProcedure = async (conn, naziv, params = []) => {
  const placeholders = params.map(() => "?").join(", ");
  const [result] = await conn.execute(`CALL ${naziv}(${placeholders})`, params);
  return Array.isArray(result[0]) ? result[0] : [];
};

// Greška iz procedure (SIGNAL SQLSTATE '45000') = poruka namijenjena korisniku
export const isPorukaZaKorisnika = (err) => err?.sqlState === "45000";
