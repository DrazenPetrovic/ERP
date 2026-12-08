import { withKlijent, callProcedure } from "./db.service.js";

// Države i mjesta za padajuće liste (unos partnera)
export const sifarnici = (bazaKlijenta) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const drzave = await callProcedure(conn, "drzave_pregled");
    const mjesta = await callProcedure(conn, "mjesta_pregled");
    return { drzave, mjesta };
  });

/**
 * @param {object} user  req.user iz JWT-a
 * @param {{naziv: string, postanskiBroj: string, drzava: string, entitet: string|null}} m
 * @param {string} ip
 */
export const mjestaUnos = (user, m, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "mjesta_unos", [
      m.naziv,
      m.postanskiBroj,
      m.drzava,
      m.entitet,
      user.korisnikId,
      user.username,
      ip?.slice(0, 45) ?? null,
    ]);
    return rows[0];
  });
