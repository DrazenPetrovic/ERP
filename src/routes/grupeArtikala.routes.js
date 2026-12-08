import { Router } from "express";
import * as GrupeArtikalaController from "../controllers/grupeArtikala.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

// Iste uloge kao za unos artikala
const smijeMijenjati = requireUloga("admin", "komercijala", "magacioner");

router.get("/", GrupeArtikalaController.pregled);
router.post("/", smijeMijenjati, GrupeArtikalaController.unos);
router.put("/:id", smijeMijenjati, GrupeArtikalaController.izmjena);
router.delete("/:id", smijeMijenjati, GrupeArtikalaController.brisanje);

export default router;
