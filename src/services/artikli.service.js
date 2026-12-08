import { withKlijent, callProcedure } from "./db.service.js";

// Šifarnici za formu unosa artikla
export const sifarnici = (bazaKlijenta) =>
  withKlijent(bazaKlijenta, async (conn) => ({
    jediniceMjere: await callProcedure(conn, "jedinice_mjere_pregled"),
    poreskeStope: await callProcedure(conn, "poreske_stope_pregled"),
    grupe: await callProcedure(conn, "grupe_artikala_pregled", [1]), // samo aktivne (009)
    vrste: await callProcedure(conn, "vrste_artikala_pregled"),
  }));

/**
 * @param {string} bazaKlijenta
 * @param {{pretraga: string|null, grupaId: number|null, vrstaId: number|null, samoAktivni: boolean, limit: number}} f
 */
export const artikliPregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "artikli_pregled", [
      f.pretraga,
      f.grupaId,
      f.vrstaId,
      f.samoAktivni ? 1 : 0,
      f.limit,
    ]),
  );

/**
 * @param {object} user  req.user iz JWT-a
 * @param {object} a     provjereni podaci artikla (vidi artikli.controller.js)
 * @param {string} ip
 * @returns {Promise<{id: number, sifra: string}>}
 */
export const artikliUnos = (user, a, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "artikli_unos", [
      a.naziv,
      a.jedinicaMjereId,
      a.poreskaStopaId,
      a.barkod,
      a.vrstaId,
      a.grupaId,
      a.minZaliha,
      a.opis,
      user.korisnikId,
      user.username,
      ip?.slice(0, 45) ?? null,
    ]);
    return rows[0];
  });
