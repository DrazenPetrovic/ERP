import { withKlijent, callProcedure, callProcedureSkupovi } from "./db.service.js";

const ip45 = (ip) => ip?.slice(0, 45) ?? null;

// Artikli sa stanjem u VP i MP magacinu, MPC po transferu i znak za nivelaciju
export const transferiArtikli = (bazaKlijenta, vpMagacinId, mpMagacinId, pretraga, limit) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "transferi_artikli", [vpMagacinId, mpMagacinId, pretraga, limit]),
  );

export const transferiPregled =(bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "transferi_pregled", [f.datumOd, f.datumDo, f.limit]),
  );

// Zaglavlje i stavke jednog transfera (null ako ne postoji)
export const transferiDetalji = (bazaKlijenta, id) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const [zaglavlje = [], stavke = []] = await callProcedureSkupovi(conn, "transferi_detalji", [id]);
    if (!zaglavlje[0]) return null;
    return { transfer: zaglavlje[0], stavke };
  });

/** @returns {Promise<{id: number, broj: number, godina: number}>} */
export const transferiUnos = (user, podaci, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "transferi_unos", [
      JSON.stringify(podaci),
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });

export const transferiStorno = (user, id, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "transferi_storno", [
      id,
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });
