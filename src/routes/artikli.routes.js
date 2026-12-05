import { Router } from "express";
import * as ArtikliController from "../controllers/artikli.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

router.get("/", ArtikliController.pregled);
router.get("/sifarnici", ArtikliController.sifarnici);
router.post(
  "/",
  requireUloga("admin", "komercijala", "magacioner"),
  ArtikliController.unos,
);

export default router;
