import { Router } from "express";
import * as PartneriController from "../controllers/partneri.controller.js";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";

const router = Router();

router.use(verifyToken);

router.get("/", PartneriController.pregled);
router.post(
  "/",
  requireUloga("admin", "komercijala", "knjigovodja"),
  PartneriController.unos,
);

export default router;
