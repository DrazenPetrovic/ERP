import { Router } from "express";
import * as ServisiController from "../controllers/servisi.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

// Modul Servis samo za klijente koji ga imaju (okvir_master.klijenti.ima_servis)
router.use((req, res, next) => {
  if (req.user?.imaServis !== true) {
    return res.status(403).json({ message: "Modul Servis nije uključen za vašu firmu." });
  }
  next();
});

const OPERATERI = ["admin", "komercijala", "magacioner", "korisnik"];

router.get("/", ServisiController.pregled);
router.get("/:id", ServisiController.detalji);
router.post("/", requireUloga(...OPERATERI), ServisiController.unos);
router.post("/:id/zatvaranje", requireUloga(...OPERATERI), ServisiController.zatvaranje);

export default router;
