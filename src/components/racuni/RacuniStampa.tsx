import { useEffect, useState } from "react";
import { apiGet } from "../../utils/api";
import { PrintModal } from "../../print/PrintModal";
import { RacunVpA4 } from "../../print/templates/RacunVpA4";
import { RacunMpA4 } from "../../print/templates/RacunMpA4";
import type { RacunStampaPodaci } from "../../print/templates/RacunA4Zajednicko";

/**
 * Štampa računa na A4: učita podatke za štampu (račun, stavke, firma,
 * ko je fakturisao) i otvori pregled sa šablonom za VP ili MP.
 */
export function RacuniStampa({
  id,
  onZatvori,
  onGreska,
}: {
  id: number;
  onZatvori: () => void;
  onGreska: (poruka: string) => void;
}) {
  const [podaci, setPodaci] = useState<RacunStampaPodaci | null>(null);

  useEffect(() => {
    let otkazano = false;
    apiGet<RacunStampaPodaci>(`/api/racuni/${id}/stampa`)
      .then((d) => !otkazano && setPodaci(d))
      .catch((e: Error) => {
        if (otkazano) return;
        onGreska(e.message);
        onZatvori();
      });
    return () => {
      otkazano = true;
    };
  }, [id, onGreska, onZatvori]);

  if (!podaci) return null;
  const r = podaci.racun;
  const oznaka = `${r.vrsta_racuna} ${r.broj}-${r.godina}`;

  return (
    <PrintModal
      naslov={`${r.storno_za ? "Storno račun" : "Račun"} ${oznaka}`}
      sadrzaj={r.vrsta_racuna === "VP" ? <RacunVpA4 {...podaci} /> : <RacunMpA4 {...podaci} />}
      onZatvori={onZatvori}
    />
  );
}
