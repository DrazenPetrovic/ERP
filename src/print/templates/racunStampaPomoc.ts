// Pomoćne funkcije za A4 šablone računa (VP i MP)

/** Fiskalno vrijeme je u bazi u UTC – prikaz u lokalnom vremenu, dd.mm.yyyy hh:mm:ss */
export const datumVrijeme = (v: string | null) => {
  if (!v) return "";
  const d = new Date(`${v.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(
    d.getMinutes(),
  )}:${p(d.getSeconds())}`;
};

/** PDV po stopama (rekapitulacija): [stopa, {osnovica, pdv}], od najveće stope */
export const pdvPoStopama = (
  stavke: { pdv_stopa: string; osnovica: string; iznos_pdv: string }[],
) => {
  const m = new Map<number, { osnovica: number; pdv: number }>();
  for (const s of stavke) {
    const k = Number(s.pdv_stopa);
    const z = m.get(k) ?? { osnovica: 0, pdv: 0 };
    z.osnovica += Number(s.osnovica);
    z.pdv += Number(s.iznos_pdv);
    m.set(k, z);
  }
  return [...m.entries()].sort((a, b) => b[0] - a[0]);
};
