import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "./config/env.js";

import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import artikliRoutes from "./routes/artikli.routes.js";
import partneriRoutes from "./routes/partneri.routes.js";
import kalkulacijeRoutes from "./routes/kalkulacije.routes.js";
import mjestaRoutes from "./routes/mjesta.routes.js";
import grupeArtikalaRoutes from "./routes/grupeArtikala.routes.js";
import magaciniRoutes from "./routes/magacini.routes.js";
import pocetnaStanjaRoutes from "./routes/pocetnaStanja.routes.js";
import karticeRoutes from "./routes/kartice.routes.js";
import racuniRoutes from "./routes/racuni.routes.js";
import esirRoutes from "./routes/esir.routes.js";
import transferiRoutes from "./routes/transferi.routes.js";
import nivelacijeRoutes from "./routes/nivelacije.routes.js";
import servisiRoutes from "./routes/servisi.routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const createApp = () => {
  const app = express();
  app.disable("x-powered-by");

  if (env.isProduction) {
    app.set("trust proxy", 1);
  }

  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.use("/api", healthRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/artikli", artikliRoutes);
  app.use("/api/partneri", partneriRoutes);
  app.use("/api/kalkulacije", kalkulacijeRoutes);
  app.use("/api/mjesta", mjestaRoutes);
  app.use("/api/grupe-artikala", grupeArtikalaRoutes);
  app.use("/api/magacini", magaciniRoutes);
  app.use("/api/pocetna-stanja", pocetnaStanjaRoutes);
  app.use("/api/kartice", karticeRoutes);
  app.use("/api/racuni", racuniRoutes);
  app.use("/api/esir", esirRoutes);
  app.use("/api/transferi", transferiRoutes);
  app.use("/api/nivelacije", nivelacijeRoutes);
  app.use("/api/servisi", servisiRoutes);

  // Serviranje frontenda u produkciji
  if (env.isProduction) {
    const distPath = path.join(__dirname, "../dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  return app;
};
