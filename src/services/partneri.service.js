import { withKlijent, callProcedure } from "./db.service.js";

/**
 * @param {string} bazaKlijenta
 * @param {{pretraga: string|null, tip: string|null, samoAktivni: boolean, limit: number}} f
 */
export const partneriPregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "partneri_pregled", [
      f.pretraga,
      f.tip,
      f.samoAktivni ? 1 : 0,
      f.limit,
    ]),
  );

/**
 * @param {object} user  req.user iz JWT-a
 * @param {object} p     provjereni podaci partnera (vidi partneri.controller.js)
 * @param {string} ip
 * @returns {Promise<{id: number, sifra: string}>}
 */
export const partneriUnos = (user, p, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "partneri_unos", [
      p.naziv,
      p.puniNaziv,
      p.tip,
      p.vrstaLica,
      p.jib,
      p.pdvBroj,
      p.pdvObveznik,
      p.adresa,
      p.postanskiBroj,
      p.mjesto,
      p.entitet,
      p.drzava,
      p.telefon,
      p.email,
      p.kontaktOsoba,
      p.ziroRacun,
      p.banka,
      p.rokPlacanjaDana,
      p.rabatProcenat,
      p.kreditniLimit,
      p.napomena,
      user.korisnikId,
      user.username,
      ip?.slice(0, 45) ?? null,
    ]);
    return rows[0];
  });
