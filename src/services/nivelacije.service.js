import { withKlijent, callProcedure } from "./db.service.js";

const ip45 = (ip) => ip?.slice(0, 45) ?? null;

export const nivelacijePregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "nivelacije_pregled", [f.datumOd, f.datumDo, f.pretraga, f.limit]),
  );

/** @returns {Promise<{id: number, broj: number, godina: number, iznos_razlike: string}>} */
export const nivelacijeUnos = (user, podaci, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "nivelacije_unos", [
      JSON.stringify(podaci),
      user.korisnikId,
      user.username,
      ip45(ip),
    ]);
    return rows[0];
  });
