import { Router } from "express";
import * as KalkulacijeController from "../controllers/kalkulacije.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

router.get("/", KalkulacijeController.pregled);
router.get("/sifarnici", KalkulacijeController.sifarnici);
router.get("/:id", KalkulacijeController.detalji);
router.post(
  "/",
  requireUloga("admin", "komercijala", "magacioner", "knjigovodja"),
  KalkulacijeController.unos,
);
router.post(
  "/:id/storno",
  requireUloga("admin", "knjigovodja"),
  KalkulacijeController.storno,
);

export default router;
