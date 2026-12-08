import { Router } from "express";
import * as MjestaController from "../controllers/mjesta.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

// Države i mjesta (šifarnici za unos partnera)
router.get("/", MjestaController.pregled);
router.post(
  "/",
  requireUloga("admin", "komercijala", "knjigovodja"),
  MjestaController.unos,
);

export default router;
