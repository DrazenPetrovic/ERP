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
 * Maloprodajni račun, A4.
 * Kolone: MPC (sa PDV) i iznos – bez rabata. Ispod tabele rekapitulacija
 * PDV-a po stopama (osnovica i PDV) i ukupno za plaćanje.
 */
export function RacunMpA4({ racun: r, stavke, firma, fakturisao }: RacunStampaPodaci) {
  const stope = pdvPoStopama(stavke);

  const kolone: { naziv: string; desno?: boolean; sirina?: string }[] = [
    { naziv: "Rb", sirina: "5%" },
    { naziv: "Šifra", sirina: "10%" },
    { naziv: "Artikal" },
    { naziv: "JM", sirina: "6%" },
    { naziv: "Kol.", desno: true, sirina: "9%" },
    { naziv: "MPC", desno: true, sirina: "11%" },
    { naziv: "PDV %", desno: true, sirina: "7%" },
    { naziv: "Iznos", desno: true, sirina: "12%" },
  ];

  return (
    <A4Strana firma={firma}>
      <ZaglavljeFirme firma={firma} naslov="Maloprodajni račun" r={r} />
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
              <td className={`${TD} text-right font-bold tabular-nums`}>{km(s.cijena)}</td>
              <td className={`${TD} text-right tabular-nums`}>{km(s.pdv_stopa)}</td>
              <td className={`${TD} text-right font-extrabold tabular-nums`}>{km(s.iznos)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 flex justify-between gap-6">
        <div className="flex-1 space-y-3">
          {/* PDV po stopama */}
          <table className="w-full border-collapse" data-pdf-red>
            <thead>
              <tr>
                <th className={`${TH} text-left`}>PDV stopa</th>
                <th className={`${TH} text-right`}>Osnovica</th>
                <th className={`${TH} text-right`}>PDV</th>
                <th className={`${TH} text-right`}>Ukupno</th>
              </tr>
            </thead>
            <tbody>
              {stope.map(([stopa, z]) => (
                <tr key={stopa}>
                  <td className={TD}>{km(stopa)}%</td>
                  <td className={`${TD} text-right tabular-nums`}>{km(z.osnovica)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{km(z.pdv)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{km(z.osnovica + z.pdv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Napomena tekst={r.napomena} />
        </div>
        <div style={{ width: "70mm" }}>
          <Rekapitulacija
            redovi={[
              { naziv: "Iznos bez PDV", iznos: r.osnovica },
              { naziv: "PDV", iznos: r.iznos_pdv },
            ]}
            ukupno={r.za_placanje}
          />
        </div>
      </div>

      <Potpisi polja={[{ naziv: "Račun izdao", ime: fakturisao }]} />
    </A4Strana>
  );
}
