import { withKlijent, callProcedure } from "./db.service.js";

// Aktivni magacini (id, sifra, naziv, vrsta: veleprodaja | maloprodaja)
export const magaciniPregled = (bazaKlijenta) =>
  withKlijent(bazaKlijenta, (conn) => callProcedure(conn, "magacini_pregled"));

/**
 * Stanje zaliha: jedan red po artiklu, VP i MP stanje (procedura zalihe_pregled).
 * @param {{pretraga: string|null, grupaId: number|null, filter: string|null, limit: number}} f
 */
export const zalihePregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "zalihe_pregled", [f.pretraga, f.grupaId, f.filter, f.limit]),
  );
