import { Router } from "express";
import * as AuthController from "../controllers/auth.controller.js";
import { loginLimiter } from "../middleware/loginLimiter.js";

const router = Router();

router.post("/login", loginLimiter, AuthController.login);
router.get("/verify", AuthController.verify);
router.post("/logout", AuthController.logout);

export default router;
