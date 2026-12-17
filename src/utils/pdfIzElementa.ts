import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const MM_TO_PX = 3.7795;

// Najveća visina jednog canvas-a — browseri imaju ograničenje (~32 767 px),
// a ogroman canvas zamrzava stranicu ("Page unresponsive").
const MAX_CANVAS_VISINA_PX = 16000;

// Od ovoliko strana dokument se smatra velikim: JPEG umjesto PNG-a i
// kreiranje u pozadini (modal se zatvara, operater radi dalje).
export const VELIKI_DOKUMENT_STRANA = 20;

export interface PdfOpcije {
  format: "A4" | "A5";
  orientation: "portrait" | "landscape";
  renderScale?: number;
  // Poziva se poslije svake iscrtane strane (za prikaz napretka).
  onNapredak?: (gotovo: number, ukupno: number) => void;
}

// Pravi PDF od HTML elementa. Dugi dokumenti se iscrtavaju u dijelovima od po
// nekoliko strana (umjesto jednog ogromnog canvas-a), uz kratku pauzu između
// dijelova da browser ostane responzivan.
export async function pdfIzElementa(
  izvor: HTMLElement,
  { format, orientation, renderScale = 2, onNapredak }: PdfOpcije,
): Promise<jsPDF> {
  const pageWidthMm =
    format === "A4"
      ? orientation === "portrait" ? 210 : 297
      : orientation === "portrait" ? 148 : 210;
  const pageHeightMm =
    format === "A4"
      ? orientation === "portrait" ? 297 : 210
      : orientation === "portrait" ? 210 : 148;
  const paperW = pageWidthMm * MM_TO_PX;
  const paperH = pageHeightMm * MM_TO_PX;

  const pdf = new jsPDF({ orientation, unit: "mm", format, compress: true });

  // Šablon koji označi elemente sa data-pdf-red dobija "pametne" prelome:
  // strana se nikad ne prelama kroz takav element (red tabele, blok potpisa).
  if (izvor.querySelector("[data-pdf-red]")) {
    return pdfSaPrelomima(izvor, pdf, {
      format,
      orientation,
      renderScale,
      onNapredak,
      paperW,
      paperH,
      pageWidthMm,
      pageHeightMm,
    });
  }

  const ukupnaVisina = Math.max(izvor.scrollHeight, 1);
  const brojStrana = Math.max(1, Math.ceil(ukupnaVisina / paperH - 0.001));
  const stranaPoDijelu = Math.max(
    1,
    Math.floor(MAX_CANVAS_VISINA_PX / (paperH * renderScale)),
  );

  const pageHeightPx = Math.round(paperH * renderScale);

  // Veliki dokumenti: JPEG je višestruko brži od PNG-a (manje "Page
  // unresponsive"). Mali dokumenti ostaju PNG kao i do sada.
  const koristiJpeg = brojStrana > VELIKI_DOKUMENT_STRANA;

  let pageIndex = 0;
  for (let prva = 0; prva < brojStrana; prva += stranaPoDijelu) {
    const offsetPx = prva * paperH;
    const visinaDijela = Math.min(
      stranaPoDijelu * paperH,
      ukupnaVisina - offsetPx,
    );
    if (visinaDijela <= 0) break;

    const canvas = await html2canvas(izvor, {
      backgroundColor: "#ffffff",
      scale: renderScale,
      useCORS: true,
      logging: false,
      windowWidth: Math.ceil(paperW),
      // html2canvas x/y su pomak u odnosu na sam element (ne apsolutne
      // koordinate stranice) — sam dodaje poziciju elementa.
      x: 0,
      y: offsetPx,
      width: Math.ceil(paperW),
      height: Math.ceil(visinaDijela),
    });

    let iscrtano = 0;
    while (iscrtano < canvas.height - 1) {
      const sliceHeightPx = Math.min(pageHeightPx, canvas.height - iscrtano);
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeightPx;
      const ctx = pageCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, sliceHeightPx);
        ctx.drawImage(
          canvas,
          0,
          iscrtano,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          canvas.width,
          sliceHeightPx,
        );
      }

      if (pageIndex > 0) pdf.addPage(format, orientation);
      pdf.addImage(
        koristiJpeg
          ? pageCanvas.toDataURL("image/jpeg", 0.92)
          : pageCanvas.toDataURL("image/png"),
        koristiJpeg ? "JPEG" : "PNG",
        0,
        0,
        pageWidthMm,
        (sliceHeightPx / pageHeightPx) * pageHeightMm,
        undefined,
        "FAST",
      );
      iscrtano += sliceHeightPx;
      pageIndex++;
      pageCanvas.width = 0;
      pageCanvas.height = 0;
      onNapredak?.(Math.min(pageIndex, brojStrana), brojStrana);

      // Kratka pauza poslije svake strane da browser ostane responzivan.
      await new Promise((r) => setTimeout(r, 0));
    }

    // Oslobodi memoriju i pusti browser da "diše" prije sljedećeg dijela.
    canvas.width = 0;
    canvas.height = 0;
    await new Promise((r) => setTimeout(r, 0));
  }

  return pdf;
}

// Margine kod pametnih preloma: prva strana počinje od vrha (šablon ima svoje
// zaglavlje), nastavne strane dobijaju gornju marginu; svaka ima donju.
const GORNJA_MARGINA_MM = 12;
const DONJA_MARGINA_MM = 10;

// Granice strana (u CSS px elementa) tako da nijedan [data-pdf-red] element
// ne bude presječen. Element viši od cijele strane se presijeca normalno.
function izracunajPrelome(
  izvor: HTMLElement,
  ukupnaVisina: number,
  paperH: number,
): [number, number][] {
  const vrh = izvor.getBoundingClientRect().top;
  const blokovi = Array.from(
    izvor.querySelectorAll<HTMLElement>("[data-pdf-red]"),
  ).map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - vrh, bottom: r.bottom - vrh };
  });

  const donja = DONJA_MARGINA_MM * MM_TO_PX;
  const gornja = GORNJA_MARGINA_MM * MM_TO_PX;
  const strane: [number, number][] = [];
  let pocetak = 0;
  while (pocetak < ukupnaVisina - 1) {
    const raspolozivo =
      strane.length === 0 ? paperH - donja : paperH - gornja - donja;
    let kraj = pocetak + raspolozivo;
    if (kraj >= ukupnaVisina) {
      kraj = ukupnaVisina;
    } else {
      // Najraniji blok koji presijeca granicu — strana se završava prije njega.
      const presjeceni = blokovi.filter(
        (b) => b.top < kraj && b.bottom > kraj && b.top > pocetak + 1,
      );
      if (presjeceni.length > 0) {
        kraj = Math.min(...presjeceni.map((b) => b.top));
      }
    }
    strane.push([pocetak, kraj]);
    pocetak = kraj;
  }
  return strane;
}

async function pdfSaPrelomima(
  izvor: HTMLElement,
  pdf: jsPDF,
  o: {
    format: "A4" | "A5";
    orientation: "portrait" | "landscape";
    renderScale: number;
    onNapredak?: (gotovo: number, ukupno: number) => void;
    paperW: number;
    paperH: number;
    pageWidthMm: number;
    pageHeightMm: number;
  },
): Promise<jsPDF> {
  const ukupnaVisina = Math.max(izvor.scrollHeight, 1);
  const strane = izracunajPrelome(izvor, ukupnaVisina, o.paperH);
  const koristiJpeg = strane.length > VELIKI_DOKUMENT_STRANA;

  for (const [i, [od, doo]] of strane.entries()) {
    const visina = Math.max(1, doo - od);
    const canvas = await html2canvas(izvor, {
      backgroundColor: "#ffffff",
      scale: o.renderScale,
      useCORS: true,
      logging: false,
      windowWidth: Math.ceil(o.paperW),
      x: 0,
      y: od,
      width: Math.ceil(o.paperW),
      height: Math.ceil(visina),
    });

    if (i > 0) pdf.addPage(o.format, o.orientation);
    pdf.addImage(
      koristiJpeg
        ? canvas.toDataURL("image/jpeg", 0.92)
        : canvas.toDataURL("image/png"),
      koristiJpeg ? "JPEG" : "PNG",
      0,
      i === 0 ? 0 : GORNJA_MARGINA_MM,
      o.pageWidthMm,
      (visina / o.paperH) * o.pageHeightMm,
      undefined,
      "FAST",
    );
    canvas.width = 0;
    canvas.height = 0;
    o.onNapredak?.(i + 1, strane.length);
    await new Promise((r) => setTimeout(r, 0));
  }

  return pdf;
}
