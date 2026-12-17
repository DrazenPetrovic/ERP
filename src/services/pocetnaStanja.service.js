import { withKlijent, callProcedure } from "./db.service.js";

// Početna stanja su samo za pregled – upisuje ih procedura zaključenja godine.

/**
 * @param {string} bazaKlijenta
 * @param {{godina: number, magacinId: number|null, pretraga: string|null}} f
 */
export const pocetnaStanjaPregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "pocetna_stanja_pregled", [f.godina, f.magacinId, f.pretraga]),
  );
