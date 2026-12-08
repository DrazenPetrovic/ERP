import mysql from "mysql2/promise";
import { dbConfig } from "../config/db.js";

const POOL_OPTIONS = {
  waitForConnections: true,
  queueLimit: 0,
  // Baza je udaljena i ide preko SSL-a: nova veza košta ~200–300 ms, a upit
  // na otvorenoj vezi ~30 ms. Zato se veze drže otvorene 10 min mirovanja
  // (mysql2 default je 60 s) i šalje se keep-alive da ih ništa usput ne prekine.
  idleTimeout: 10 * 60 * 1000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 30 * 1000,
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

// Otvori vezu na bazu klijenta unaprijed (npr. odmah po prijavi), da prvi
// ekran ne čeka uspostavljanje SSL veze. Greška se ignoriše – prvi pravi
// upit će je prijaviti.
export const zagrijKlijenta = (bazaKlijenta) => {
  if (!NAZIV_BAZE_REGEX.test(bazaKlijenta || "")) return;
  withKlijent(bazaKlijenta, (conn) => conn.ping()).catch(() => {});
};

// Poziva proceduru i vraća prvi skup redova (CALL vraća [redovi, OkPacket])
export const callProcedure = async (conn, naziv, params = []) => {
  const placeholders = params.map(() => "?").join(", ");
  const [result] = await conn.execute(`CALL ${naziv}(${placeholders})`, params);
  return Array.isArray(result[0]) ? result[0] : [];
};

// Kao callProcedure, ali vraća SVE skupove redova (procedure sa više SELECT-a)
export const callProcedureSkupovi = async (conn, naziv, params = []) => {
  const placeholders = params.map(() => "?").join(", ");
  const [result] = await conn.execute(`CALL ${naziv}(${placeholders})`, params);
  return Array.isArray(result) ? result.filter(Array.isArray) : [];
};

// Greška iz procedure (SIGNAL SQLSTATE '45000') = poruka namijenjena korisniku
export const isPorukaZaKorisnika = (err) => err?.sqlState === "45000";
