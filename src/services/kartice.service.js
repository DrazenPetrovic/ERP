import { withKlijent, callProcedureSkupovi } from "./db.service.js";

// Zaokruživanje količina na 3 decimale (DECIMAL(15,3)), bez grešaka sabiranja
const kol3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Kartica artikla za jednu godinu (vidi proceduru kartice_artikala_pregled).
 * Stavke dobijaju:
 *   saldo          – stanje poslije reda u izabranom opsegu (oba magacina = zbir)
 *   saldo_magacina – stanje poslije reda samo u magacinu tog reda
 * dozvoljen(red) – magacini koje korisnik smije vidjeti (filtrira se prije
 * računanja salda, da saldo ne uključi skriveni magacin).
 * @returns {Promise<null | {artikal: object, zalihe: object[], stavke: object[]}>}
 */
export const karticaArtikla = (bazaKlijenta, artikalId, godina, magacinId, dozvoljen) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const [artikal = [], zalihe = [], stavke = []] = await callProcedureSkupovi(
      conn,
      "kartice_artikala_pregled",
      [artikalId, godina, magacinId],
    );
    if (!artikal[0]) return null;

    let saldo = 0;
    const poMagacinu = new Map();
    const redovi = stavke.filter(dozvoljen).map((s, i) => {
      const promjena = Number(s.ulaz ?? 0) - Number(s.izlaz ?? 0);
      saldo = kol3(saldo + promjena);
      const m = kol3((poMagacinu.get(s.magacin_id) ?? 0) + promjena);
      poMagacinu.set(s.magacin_id, m);
      return { rb: i + 1, ...s, saldo, saldo_magacina: m };
    });

    return { artikal: artikal[0], zalihe: zalihe.filter(dozvoljen), stavke: redovi };
  });

// Zaokruživanje iznosa na 2 decimale (DECIMAL(15,2))
const km2 = (v) => Math.round(v * 100) / 100;

/**
 * Kartica partnera za jednu godinu (vidi proceduru kartice_partnera_pregled).
 * Stavke dobijaju saldo = duguje − potražuje poslije reda
 * (> 0 partner duguje nama, < 0 mi dugujemo partneru).
 * stanje (danas): saldo, dospjelo i nedospjelo. Dospjelo se računa po
 * pravilu da plaćanja zatvaraju najstarije dokumente: dospjeli dio salda
 * je ono što ostane kad se oduzmu dokumenti kojima valuta još nije prošla.
 * @returns {Promise<null | {partner: object, stanje: object, stavke: object[]}>}
 */
export const karticaPartnera = (bazaKlijenta, partnerId, godina) =>
  withKlijent(bazaKlijenta, async (conn) => {
    const [partner = [], stanjeRed = [], stavke = []] = await callProcedureSkupovi(
      conn,
      "kartice_partnera_pregled",
      [partnerId, godina],
    );
    if (!partner[0]) return null;

    let saldo = 0;
    const redovi = stavke.map((s, i) => {
      saldo = km2(saldo + Number(s.duguje ?? 0) - Number(s.potrazuje ?? 0));
      return { rb: i + 1, ...s, saldo };
    });

    const st = stanjeRed[0] ?? {};
    const ukupno = km2(Number(st.saldo ?? 0));
    const nedDuguje = Number(st.nedospjelo_duguje ?? 0);
    const nedPotrazuje = Number(st.nedospjelo_potrazuje ?? 0);
    const nedospjelo = ukupno > 0
      ? Math.min(ukupno, Math.max(nedDuguje, 0))
      : ukupno < 0
        ? -Math.min(-ukupno, Math.max(nedPotrazuje, 0))
        : 0;

    return {
      partner: partner[0],
      stanje: { saldo: ukupno, nedospjelo: km2(nedospjelo), dospjelo: km2(ukupno - nedospjelo) },
      stavke: redovi,
    };
  });
