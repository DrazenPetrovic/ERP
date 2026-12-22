import { withKlijent, callProcedure } from "./db.service.js";

const ip45 = (ip) => ip?.slice(0, 45) ?? null;

/**
 * @param {string} bazaKlijenta
 * @param {{status: string|null, pretraga: string|null, datumOd: string|null, datumDo: string|null, limit: number}} f
 */
export const servisiPregled = (bazaKlijenta, f) =>
  withKlijent(bazaKlijenta, (conn) =>
    callProcedure(conn, "servisi_pregled", [f.status, f.pretraga, f.datumOd, f.datumDo, f.limit]),
  );

// Jedan nalog (null ako ne postoji)
export const servisiDetalji = (bazaKlijenta, id) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "servisi_detalji", [id]);
    return rows[0] ?? null;
  });

/** @returns {Promise<{id: number, broj: number, godina: number}>} */
export const servisiUnos = (user, s, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "servisi_unos", [
      s.datum,
      s.kupacIme,
      s.kupacTelefon,
      s.kupacEmail,
      s.vrstaUredjaja,
      s.marka,
      s.model,
      s.imei,
      s.oprema,
      s.stanjeUredjaja,
      s.opisKvara,
      s.procjenaCijene,
      s.rokZavrsetka,
      s.napomena,
      user.korisnikId,
      user.username,
      user.imeKorisnika ?? null,
      ip45(ip),
    ]);
    return rows[0];
  });

export const servisiZatvaranje = (user, id, z, ip) =>
  withKlijent(user.bazaKlijenta, async (conn) => {
    const rows = await callProcedure(conn, "servisi_zatvaranje", [
      id,
      z.datum,
      z.ishod,
      z.izvrseniRadovi,
      z.ugradjeniDijelovi,
      z.cijenaUsluge,
      z.napomena,
      user.korisnikId,
      user.username,
      user.imeKorisnika ?? null,
      ip45(ip),
    ]);
    return rows[0];
  });
