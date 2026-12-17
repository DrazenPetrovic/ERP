import { Router } from "express";
import { verifyToken } from "../middleware/auth.js";
import { requireUloga } from "../middleware/uloge.js";
import { esirInvoiceType, esirSamoJson, esirUredjaj } from "../config/esir.js";

// Podešavanja ESIR uređaja klijenta (iz .env_esir) za browser, koji
// uređaj zove direktno na lokalnoj mreži. Svaki korisnik dobija samo
// podešavanja svoje firme (baza iz JWT-a).
const router = Router();

router.use(verifyToken);
router.use(requireUloga("admin", "komercijala", "magacioner", "knjigovodja", "korisnik"));

const dozvoljen = (user, uredjaj) =>
  uredjaj === "VP" ? user.imaVeleprodaju !== false : user.imaMaloprodaju !== false;

// PIN se ne šalje ovdje – samo da li je podešen (vidi POST /pin)
router.get("/konfiguracija", (req, res) => {
  const uredjaji = {};
  for (const u of ["VP", "MP"]) {
    const p = dozvoljen(req.user, u) ? esirUredjaj(req.user.bazaKlijenta, u) : null;
    uredjaji[u] = p
      ? { url: p.url, apiKey: p.apiKey, imaPin: !!p.pin, stampa: p.stampa, sirina: p.sirina }
      : null;
  }
  res.json({
    invoiceType: esirInvoiceType(req.user.bazaKlijenta),
    samoJson: esirSamoJson(req.user.bazaKlijenta),
    uredjaji,
  });
});

// PIN za automatski unos – tek kad operater to izričito odobri
router.post("/pin", (req, res) => {
  const uredjaj = req.body?.uredjaj;
  if (!["VP", "MP"].includes(uredjaj) || !dozvoljen(req.user, uredjaj)) {
    return res.status(400).json({ message: "Neispravan uređaj." });
  }
  const p = esirUredjaj(req.user.bazaKlijenta, uredjaj);
  if (!p?.pin) return res.status(404).json({ message: "PIN nije podešen u .env_esir." });
  console.log(
    `ESIR PIN (${uredjaj}) preuzeo ${req.user.username} [${req.user.bazaKlijenta}] ${new Date().toISOString()}`,
  );
  res.json({ pin: p.pin });
});

export default router;
