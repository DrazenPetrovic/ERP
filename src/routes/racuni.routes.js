import { Router } from "express";
import * as RacuniController from "../controllers/racuni.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

// Izdavanje i fiskalizacija – i prodavci (uloga "korisnik")
const IZDAVANJE = ["admin", "komercijala", "magacioner", "knjigovodja", "korisnik"];

router.get("/", RacuniController.pregled);
router.get("/artikli", RacuniController.artikli);
router.get("/:id", RacuniController.detalji);
router.get("/:id/stampa", RacuniController.stampa);
router.post("/", requireUloga(...IZDAVANJE), RacuniController.unos);
router.get("/:id/esir-zahtjev", requireUloga(...IZDAVANJE), RacuniController.esirZahtjev);
router.post("/:id/fiskalizacija", requireUloga(...IZDAVANJE), RacuniController.fiskalizacija);
router.post(
  "/:id/storno",
  requireUloga("admin", "knjigovodja", "komercijala"),
  RacuniController.storno,
);

export default router;
