import { Router } from "express";
import * as KarticeController from "../controllers/kartice.controller.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

router.use(verifyToken);

router.get("/artikli/:id", KarticeController.artikal);
router.get("/partneri/:id", KarticeController.partner);

export default router;
