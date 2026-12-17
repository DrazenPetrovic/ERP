import { Router } from "express";
import * as PocetnaStanjaController from "../controllers/pocetnaStanja.controller.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();

router.use(verifyToken);

// Samo pregled – početna stanja upisuje procedura zaključenja godine
router.get("/", PocetnaStanjaController.pregled);

export default router;
