import { km, kol } from "../../utils/brojevi";
import {
  A4Strana,
  KupacIDatumi,
  Napomena,
  Potpisi,
  Rekapitulacija,
  TD,
  TH,
  ZaglavljeFirme,
  type RacunStampaPodaci,
} from "./RacunA4Zajednicko";
import { pdvPoStopama } from "./racunStampaPomoc";

/**
 * Veleprodajni račun (račun/otpremnica), A4.
 * Kolone: VPC, rabat, osnova (cijena bez PDV poslije rabata), vrijednost
 * (osnovica), PDV, ukupno. Rekapitulacija: vrijednost po VPC, rabat,
 * osnovica, PDV po stopama, za plaćanje.
 */
export function RacunVpA4({ racun: r, stavke, firma, fakturisao }: RacunStampaPodaci) {
  const vrijednostVpc = stavke.reduce((z, s) => z + Number(s.cijena) * Number(s.kolicina), 0);
  const osnovica = Number(r.osnovica);
  const rabat = vrijednostVpc - osnovica;

  const kolone: { naziv: string; desno?: boolean; sirina?: string }[] = [
    { naziv: "Rb", sirina: "4%" },
    { naziv: "Šifra", sirina: "8%" },
    { naziv: "Artikal" },
    { naziv: "JM", sirina: "5%" },
    { naziv: "Kol.", desno: true, sirina: "7%" },
    { naziv: "VPC", desno: true, sirina: "8%" },
    { naziv: "Rab", desno: true, sirina: "6%" },
    { naziv: "Osnova", desno: true, sirina: "8%" },
    { naziv: "Vrijednost", desno: true, sirina: "9%" },
    { naziv: "PDV", desno: true, sirina: "8%" },
    { naziv: "Ukupno", desno: true, sirina: "10%" },
  ];

  return (
    <A4Strana firma={firma}>
      <ZaglavljeFirme firma={firma} naslov="Račun / Otpremnica" r={r} />
      <KupacIDatumi r={r} firma={firma} />

      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr>
            {kolone.map((k) => (
              <th
                key={k.naziv}
                className={`${TH} ${k.desno ? "text-right" : "text-left"}`}
                style={k.sirina ? { width: k.sirina } : undefined}
              >
                {k.naziv}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stavke.map((s, i) => (
            <tr key={s.id} className={i % 2 === 0 ? "bg-brand-bg" : "bg-white"} data-pdf-red>
              <td className={TD}>{s.rb}</td>
              <td className={`${TD} font-mono text-[10px]`}>{s.artikal_sifra}</td>
              <td className={`${TD} font-semibold`}>{s.artikal}</td>
              <td className={TD}>{s.jedinica_mjere}</td>
              <td className={`${TD} text-right tabular-nums`}>{kol(s.kolicina)}</td>
              <td className={`${TD} text-right tabular-nums`}>{km(s.cijena)}</td>
              <td className={`${TD} text-right tabular-nums`}>{km(s.rabat_procenat)}</td>
              <td className={`${TD} text-right font-bold tabular-nums`}>{km(s.cijena_bez_pdv)}</td>
              <td className={`${TD} text-right tabular-nums`}>{km(s.osnovica)}</td>
              <td className={`${TD} text-right tabular-nums`}>{km(s.iznos_pdv)}</td>
              <td className={`${TD} text-right font-extrabold tabular-nums`}>{km(s.iznos)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 flex justify-between gap-6">
        <div className="flex-1">
          <Napomena tekst={r.napomena} />
        </div>
        <div style={{ width: "70mm" }}>
          <Rekapitulacija
            redovi={[
              { naziv: "Vrijednost po VPC", iznos: vrijednostVpc },
              { naziv: "Rabat", iznos: rabat },
              { naziv: "Osnovica", iznos: osnovica },
              ...pdvPoStopama(stavke).map(([stopa, z]) => ({
                naziv: `PDV ${km(stopa)}%`,
                iznos: z.pdv,
              })),
            ]}
            ukupno={r.za_placanje}
          />
        </div>
      </div>

      <Potpisi
        polja={[
          { naziv: "Fakturisao", ime: fakturisao },
          { naziv: "Robu primio" },
        ]}
      />
    </A4Strana>
  );
}
