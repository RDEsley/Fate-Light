/**
 * Planilha .xlsx mínima, sem dependência: um ZIP sem compressão com o XML do Office Open XML.
 * Cabeçalho destacado e congelado, filtro, larguras de coluna, datas e valores de verdade (a
 * planilha soma e ordena) e uma linha de total que respeita o filtro.
 */

export type SheetCell =
  | { kind: "date"; iso: string | null }
  | { kind: "money"; cents: number | null }
  | { kind: "text"; value: string };

export type SheetColumn = {
  header: string;
  /** Largura em caracteres, como o Excel mede. */
  width: number;
};

export type Sheet = {
  columns: readonly SheetColumn[];
  name: string;
  rows: readonly (readonly SheetCell[])[];
};

const styles = {
  date: 2,
  header: 1,
  money: 3,
  text: 0,
  totalLabel: 4,
  totalMoney: 5,
} as const;

// Controle fora de \t, \n e \r não é XML válido: o Excel recusaria o arquivo inteiro.
const invalidXml = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

function xmlText(value: string) {
  return value
    .replace(invalidXml, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Letra da coluna a partir do índice 0: A, B, ..., Z, AA. */
export function columnName(index: number) {
  let name = "";
  let current = index + 1;
  while (current > 0) {
    const remainder = (current - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    current = Math.floor((current - 1) / 26);
  }
  return name;
}

/** Número de série da data no Excel (dias desde 30/12/1899), sem passar pelo fuso. */
export function excelDateSerial(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return (Date.UTC(year!, month! - 1, day!) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function cellXml(cell: SheetCell, reference: string) {
  if (cell.kind === "money") {
    return cell.cents === null
      ? `<c r="${reference}" s="${styles.money}"/>`
      : `<c r="${reference}" s="${styles.money}"><v>${cell.cents / 100}</v></c>`;
  }
  if (cell.kind === "date") {
    return cell.iso
      ? `<c r="${reference}" s="${styles.date}"><v>${excelDateSerial(cell.iso)}</v></c>`
      : `<c r="${reference}" s="${styles.date}"/>`;
  }
  if (!cell.value) return `<c r="${reference}"/>`;
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlText(cell.value)}</t></is></c>`;
}

function headerXml(columns: readonly SheetColumn[]) {
  const cells = columns.map(
    (column, index) =>
      `<c r="${columnName(index)}1" s="${styles.header}" t="inlineStr"><is><t>${xmlText(column.header)}</t></is></c>`,
  );
  return `<row r="1">${cells.join("")}</row>`;
}

/** Total das colunas de valor; SUBTOTAL(109) ignora as linhas escondidas pelo filtro. */
function totalXml(sheet: Sheet, rowNumber: number) {
  const lastData = rowNumber - 2;
  const moneyColumns = new Set(
    sheet.columns
      .map((_, index) => index)
      .filter((index) => sheet.rows.some((row) => row[index]?.kind === "money")),
  );
  const cells = sheet.columns.map((_, index) => {
    const reference = `${columnName(index)}${rowNumber}`;
    if (index === 0) {
      return `<c r="${reference}" s="${styles.totalLabel}" t="inlineStr"><is><t>Total</t></is></c>`;
    }
    if (!moneyColumns.has(index)) return `<c r="${reference}" s="${styles.totalLabel}"/>`;
    const column = columnName(index);
    return `<c r="${reference}" s="${styles.totalMoney}"><f>SUBTOTAL(109,${column}2:${column}${lastData})</f></c>`;
  });
  return `<row r="${rowNumber}">${cells.join("")}</row>`;
}

function sheetXml(sheet: Sheet) {
  const lastColumn = columnName(Math.max(0, sheet.columns.length - 1));
  const lastRow = sheet.rows.length + 1;
  const columns = sheet.columns
    .map(
      (column, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`,
    )
    .join("");
  const rows = sheet.rows.map((row, rowIndex) => {
    const number = rowIndex + 2;
    const cells = sheet.columns.map((_, index) =>
      cellXml(row[index] ?? { kind: "text", value: "" }, `${columnName(index)}${number}`),
    );
    return `<row r="${number}">${cells.join("")}</row>`;
  });
  // Uma linha em branco separa os dados do total, para o filtro não pegar o total junto.
  const total = sheet.rows.length ? totalXml(sheet, lastRow + 2) : "";
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="16"/>',
    `<cols>${columns}</cols>`,
    `<sheetData>${headerXml(sheet.columns)}${rows.join("")}${total}</sheetData>`,
    `<autoFilter ref="A1:${lastColumn}${lastRow}"/>`,
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
    "</worksheet>",
  ].join("");
}

const stylesXml = [
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>',
  '<numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00;[Red]-&quot;R$&quot; #,##0.00"/></numFmts>',
  '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font>',
  '<font><b/><sz val="11"/><color rgb="FF1F3B33"/><name val="Calibri"/></font>',
  '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>',
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE3F4EC"/><bgColor indexed="64"/></patternFill></fill></fills>',
  '<borders count="3"><border/>',
  '<border><bottom style="medium"><color rgb="FF2E7D5B"/></bottom></border>',
  '<border><top style="thin"><color rgb="FF8AA79A"/></top></border></borders>',
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
  '<cellXfs count="6">',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/>',
  '<xf numFmtId="165" fontId="2" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>',
  "</cellXfs>",
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
  "</styleSheet>",
].join("");

function workbookXml(name: string) {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets><sheet name="${xmlText(name.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets>`,
    // Sem valor guardado no total: a planilha recalcula ao abrir.
    '<calcPr calcId="191029" fullCalcOnLoad="1"/>',
    "</workbook>",
  ].join("");
}

const contentTypesXml = [
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
  '<Default Extension="xml" ContentType="application/xml"/>',
  '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
  '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
  '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
  "</Types>",
].join("");

const rootRelsXml = [
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
  "</Relationships>",
].join("");

const workbookRelsXml = [
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  "</Relationships>",
].join("");

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

export function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** ZIP só com "store" (sem compressão): o suficiente para o .xlsx e sem biblioteca. */
export function zipStore(
  files: readonly { content: string; name: string }[],
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x0800, true); // nomes em UTF-8
    header.setUint32(14, crc, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, name.length, true);
    local.push(new Uint8Array(header.buffer), name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);

    offset += 30 + name.length + data.length;
  }

  const centralSize = central.reduce((total, part) => total + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const parts = [...local, ...central, new Uint8Array(end.buffer)];
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let position = 0;
  for (const part of parts) {
    output.set(part, position);
    position += part.length;
  }
  return output;
}

export function xlsxWorkbook(sheet: Sheet) {
  return zipStore([
    { content: contentTypesXml, name: "[Content_Types].xml" },
    { content: rootRelsXml, name: "_rels/.rels" },
    { content: workbookXml(sheet.name), name: "xl/workbook.xml" },
    { content: workbookRelsXml, name: "xl/_rels/workbook.xml.rels" },
    { content: stylesXml, name: "xl/styles.xml" },
    { content: sheetXml(sheet), name: "xl/worksheets/sheet1.xml" },
  ]);
}

export function xlsxResponse(content: Uint8Array<ArrayBuffer>, filename: string) {
  return new Response(content, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
