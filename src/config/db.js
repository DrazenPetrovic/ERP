import fs from "fs";

// Konekcija na centralnu (master) bazu. Baze klijenata su na ISTOM serveru i
// portu – mijenja se samo ime baze (vidi CLAUDE.md, "Baza podataka").
//
// SSL (DB_SSL=true) je obavezan kad se baza spaja preko interneta.
// DB_SSL_CA = putanja do ca.pem sa MySQL servera (/var/lib/mysql/ca.pem):
// sa njim se provjerava da je server zaista naš. Bez njega veza je šifrovana,
// ali identitet servera se ne provjerava.
const buildSsl = () => {
  if (process.env.DB_SSL !== "true") return undefined;
  const caPath = process.env.DB_SSL_CA;
  if (caPath) {
    return { ca: fs.readFileSync(caPath, "utf8"), rejectUnauthorized: true };
  }
  console.warn("UPOZORENJE: DB_SSL_CA nije postavljen – certifikat baze se ne provjerava.");
  return { rejectUnauthorized: false };
};

export const dbConfig = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_MASTER_NAME || "okvir_master",
  ssl: buildSsl(),
};
