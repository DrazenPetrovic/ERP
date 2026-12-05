import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

// Štiti rute: u req.user stavlja podatke iz tokena (klijentId, bazaKlijenta, uloga...)
export const verifyToken = (req, res, next) => {
  try {
    const token = req.cookies.authToken;
    if (!token) {
      return res.status(401).json({ error: "Nedostaje autorizacija" });
    }
    req.user = jwt.verify(token, env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Nevažeći token" });
  }
};
