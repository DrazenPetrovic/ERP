import { withKlijent, callProcedure } from "./db.service.js";

const ip45 = (ip) => ip?.slice(0, 45) ?? null;

/** @param {boolean} samoAktivne */
export const grupePregled = (bazaKlijenta, samoAktivne) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "grupe_artikala_pregled", [samoAktivne ? 1 : 0]),
  );

/** @param {{sifra: string|null, naziv: string, nadredjenaId: number|null}} g */
export const grupeUnos = (user, g, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "grupe_artikala_unos", [
      g.sifra,
      g.naziv,
      g.nadredjenaId,
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });

/** @param {{sifra: string, naziv: string, nadredjenaId: number|null, aktivna: boolean}} g */
export const grupeIzmjena = (user, grupaId, g, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "grupe_artikala_izmjena", [
      grupaId,
      g.sifra,
      g.naziv,
      g.nadredjenaId,
      g.aktivna ? 1 : 0,
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });

export const grupeBrisanje = (user, grupaId, ip) =>
  withKlijent(user.bazaKlijenta, (conn) =>
    callProcedure(conn, "grupe_artikala_brisanje", [
      grupaId,
      user.korisnikId,
      user.username,
      ip45(ip),
    ]),
  );
