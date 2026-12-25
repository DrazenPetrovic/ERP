import dotenv from "dotenv";
dotenv.config();

const NODE_ENV = process.env.NODE_ENV || "development";
const isProduction = NODE_ENV === "production";

if (isProduction && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET mora biti postavljen (min. 32 karaktera) u produkciji.");
}

export const env = {
  PORT: Number(process.env.PORT || 3020),
  NODE_ENV,
  isProduction,
  FRONTEND_URL: process.env.FRONTEND_URL || "http://localhost:5180",
  // Pod-putanja na domenu (npr. /extramobil); "/" = korijen. Koristi se za
  // putanju cookie-ja, da se ne sudara sa drugim aplikacijama na istom domenu.
  BASE_PATH: (process.env.BASE_PATH || "").replace(/\/+$/, "") || "/",
  JWT_SECRET: process.env.JWT_SECRET || "dev-only-secret-ne-koristiti-u-produkciji",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "8h",
  // Privremeni korisnik za razvoj – nikad aktivan u produkciji
  DEV_LOGIN_USER: isProduction ? "" : process.env.DEV_LOGIN_USER || "",
  DEV_LOGIN_PASSWORD: isProduction ? "" : process.env.DEV_LOGIN_PASSWORD || "",
};
