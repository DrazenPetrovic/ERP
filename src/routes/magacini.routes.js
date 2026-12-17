import { Router } from "express";
import * as MagaciniController from "../controllers/magacini.controller.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

router.use(verifyToken);

router.get("/", MagaciniController.pregled);
router.get("/zalihe", MagaciniController.zalihe);

export default router;
