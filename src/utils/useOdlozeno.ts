import { useEffect, useState } from "react";

/**
 * Vrijednost koja kasni za unosom (npr. pretraga dok se kuca), da se server
 * ne pita na svaki otkucaj. Prva vrijednost se vraća ODMAH – otvaranje
 * pregleda ne čeka; čeka se samo dok korisnik kuca.
 */
export function useOdlozeno<T>(vrijednost: T, kasnjenjeMs = 300): T {
  const [odlozena, setOdlozena] = useState(vrijednost);
  useEffect(() => {
    if (Object.is(vrijednost, odlozena)) return;
    const t = setTimeout(() => setOdlozena(vrijednost), kasnjenjeMs);
    return () => clearTimeout(t);
  }, [vrijednost, odlozena, kasnjenjeMs]);
  return odlozena;
}
