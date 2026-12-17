import { Router } from "express";
import * as NivelacijeController from "../controllers/nivelacije.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

router.get("/", NivelacijeController.pregled);
router.post(
  "/",
  requireUloga("admin", "komercijala", "magacioner", "knjigovodja"),
  NivelacijeController.unos,
);

export default router;
