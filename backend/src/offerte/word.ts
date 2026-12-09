/**
 * Documento d'offerta in Word (fase 5, blocco F5; scelta tecnica: libreria `docx`). Trasforma il contenuto
 * costruito da `documentoOfferta` (solo campi ammessi, senza costi né margini) in un file .docx: titolo,
 * intestazione, sezioni con paragrafi e tabelle, piè di pagina con numero e revisione.
 */
import { StreamableFile } from '@nestjs/common';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { DocumentoOfferta, Tabella } from './esportazioni-offerte.js';

const CARATTERE = 'Calibri';
const BORDO = { style: BorderStyle.SINGLE, size: 4, color: 'B7BFCC' };

function cella(testo: string, opzioni: { destra?: boolean; grassetto?: boolean; sfondo?: string } = {}) {
  return new TableCell({
    children: [
      new Paragraph({
        alignment: opzioni.destra ? AlignmentType.RIGHT : AlignmentType.LEFT,
        children: [new TextRun({ text: testo, bold: opzioni.grassetto, font: CARATTERE, size: 21 })],
      }),
    ],
    shading: opzioni.sfondo ? { type: ShadingType.CLEAR, color: 'auto', fill: opzioni.sfondo } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
  });
}

function tabella(t: Tabella) {
  const riga = (valori: string[], extra: { grassetto?: boolean; sfondo?: string } = {}) =>
    new TableRow({ children: valori.map((v, i) => cella(v, { destra: t.destra.includes(i), ...extra })) });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: BORDO, bottom: BORDO, left: BORDO, right: BORDO, insideHorizontal: BORDO, insideVertical: BORDO },
    rows: [
      new TableRow({ tableHeader: true, children: t.intestazione.map((v, i) => cella(v, { destra: t.destra.includes(i), grassetto: true, sfondo: 'E8ECF2' })) }),
      ...t.righe.map((r) => riga(r)),
      ...(t.totale ? [riga(t.totale, { grassetto: true })] : []),
    ],
  });
}

const paragrafo = (testo: string) => new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: testo, font: CARATTERE, size: 22 })] });

/** Il documento come file Word, pronto da scaricare. */
export async function word(d: DocumentoOfferta): Promise<Buffer> {
  const corpo: (Paragraph | Table)[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 240 }, children: [new TextRun({ text: d.titolo, font: CARATTERE })] }),
    ...d.intestazione.map((r) => new Paragraph({ children: [new TextRun({ text: r, font: CARATTERE, size: 22 })] })),
  ];
  for (const s of d.sezioni) {
    corpo.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 320, after: 120 }, children: [new TextRun({ text: s.titolo, font: CARATTERE })] }));
    corpo.push(...s.paragrafi.map(paragrafo));
    if (s.tabella) corpo.push(tabella(s.tabella), new Paragraph({ children: [] }));
    corpo.push(...(s.dopo ?? []).map(paragrafo));
  }
  const documento = new Document({
    creator: 'ToolPM',
    title: d.titolo,
    styles: { default: { document: { run: { font: CARATTERE, size: 22 } } } },
    sections: [
      {
        footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: d.piede, font: CARATTERE, size: 18, color: '6B7280' })] })] }) },
        children: corpo,
      },
    ],
  });
  return Packer.toBuffer(documento);
}

/** File .docx da scaricare con il nome dato. */
export async function fileWord(d: DocumentoOfferta, nome: string): Promise<StreamableFile> {
  return new StreamableFile(await word(d), {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    disposition: `attachment; filename="${nome}"`,
  });
}
