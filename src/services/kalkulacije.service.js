import { withKlijent, callProcedure, callProcedureSkupovi } from "./db.service.js";

// Magacini, vrste zavisnih troškova i standardna stopa PDV-a za formu
export const sifarnici = (bazaKlijenta) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const [magacini = [], vrsteTroskova = [], stopa = []] = await callProcedureSkupovi(
      conn,
      "kalkulacije_sifarnici",
    );
    return { magacini, vrsteTroskova, standardnaStopaPdv: stopa[0]?.stopa ?? "0" };
  });

/**
 * @param {string} bazaKlijenta
 * @param {{vrsta: string|null, datumOd: string|null, datumDo: string|null, pretraga: string|null, limit: number}} f
 */
export const kalkulacijePregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "kalkulacije_pregled", [
      f.vrsta,
      f.datumOd,
      f.datumDo,
      f.pretraga,
      f.limit,
    ]),
  );

// Zaglavlje, stavke i zavisni troškovi jedne kalkulacije (null ako ne postoji)
export const kalkulacijeDetalji = (bazaKlijenta, id) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const [zaglavlje = [], stavke = [], troskovi = []] = await callProcedureSkupovi(
      conn,
      "kalkulacije_detalji",
      [id],
    );
    if (!zaglavlje[0]) return null;
    return { kalkulacija: zaglavlje[0], stavke, troskovi };
  });

/**
 * @param {object} user  req.user iz JWT-a
 * @param {object} podaci provjereni podaci (vidi kalkulacije.controller.js) – idu kao JSON
 * @param {string} ip
 * @returns {Promise<{id: number, vrsta_kalkulacije: string, broj: number, godina: number}>}
 */
export const kalkulacijeUnos = (user, podaci, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "kalkulacije_unos", [
      JSON.stringify(podaci),
      user.korisnikId,
      user.username,
      ip?.slice(0, 45) ?? null,
    ]);
    return rows[0];
  });

export const kalkulacijeStorno = (user, id, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "kalkulacije_storno", [
      id,
      user.korisnikId,
      user.username,
      ip?.slice(0, 45) ?? null,
    ]);
    return rows[0];
  });
