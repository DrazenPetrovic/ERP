import { Router } from "express";
import * as TransferiController from "../controllers/transferi.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

router.get("/", TransferiController.pregled);
router.get("/artikli", TransferiController.artikli);
router.get("/:id",TransferiController.detalji);
router.post(
  "/",
  requireUloga("admin", "komercijala", "magacioner", "knjigovodja"),
  TransferiController.unos,
);
router.post("/:id/storno", requireUloga("admin", "knjigovodja"), TransferiController.storno);

export default router;
