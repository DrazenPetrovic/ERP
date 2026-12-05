// Dozvoljava rutu samo navedenim ulogama (provjera na serveru, CLAUDE.md pravilo 9).
// Ide POSLIJE verifyToken.
export const requireUloga =
  (...uloge) =>
  (req, res, next) => {
    if (!req.user || !uloge.includes(req.user.uloga)) {
      return res.status(403).json({ message: "Nemate pravo na ovu radnju." });
    }
    next();
  };
