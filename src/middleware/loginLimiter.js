// Jednostavna zaštita od pogađanja lozinke: max 5 neuspjelih pokušaja
// po IP adresi + korisničkom imenu u 15 minuta.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const attempts = new Map();

const keyOf = (req) =>
  `${req.ip}|${String(req.body?.username || "").trim().toLowerCase()}`;

const cleanup = (now) => {
  for (const [key, entry] of attempts) {
    if (now - entry.first > WINDOW_MS) attempts.delete(key);
  }
};

export const loginLimiter = (req, res, next) => {
  const now = Date.now();
  cleanup(now);
  const entry = attempts.get(keyOf(req));
  if (entry && entry.count >= MAX_ATTEMPTS) {
    const minuta = Math.ceil((WINDOW_MS - (now - entry.first)) / 60000);
    return res.status(429).json({
      success: false,
      message: `Previše neuspjelih pokušaja. Pokušajte ponovo za ${minuta} min.`,
    });
  }
  next();
};

export const recordFailedLogin = (req) => {
  const key = keyOf(req);
  const entry = attempts.get(key);
  if (entry) entry.count += 1;
  else attempts.set(key, { count: 1, first: Date.now() });
};

export const clearFailedLogins = (req) => {
  attempts.delete(keyOf(req));
};
