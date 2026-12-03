import { crc32, deflateRawSync } from "node:zlib";

import readWorkbook from "read-excel-file/node";
import { describe, expect, it } from "vitest";

import { isSafeXlsxArchive } from "@/features/import/xlsx-guard";

type Entry = { data: Buffer; name: string; stored?: boolean };

/** Zip mínimo, do jeito que Excel e LibreOffice gravam: cabeçalho local, dados e diretório. */
function buildZip(entries: Entry[]) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const body = entry.stored ? entry.data : deflateRawSync(entry.data, { level: 9 });
    const method = entry.stored ? 0 : 8;
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function workbook(sheetData: string) {
  const xml = (text: string) => Buffer.from(`<?xml version="1.0"?>${text}`);
  return buildZip([
    {
      data: xml(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      ),
      name: "[Content_Types].xml",
    },
    {
      data: xml(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
      name: "_rels/.rels",
    },
    {
      data: xml(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Clientes" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      name: "xl/workbook.xml",
    },
    {
      data: xml(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      name: "xl/_rels/workbook.xml.rels",
    },
    {
      data: xml(
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetData}</sheetData></worksheet>`,
      ),
      name: "xl/worksheets/sheet1.xml",
    },
  ]);
}

const cell = (row: number, text: string) =>
  `<row r="${row}"><c r="A${row}" t="inlineStr"><is><t>${text}</t></is></c></row>`;

describe("isSafeXlsxArchive", () => {
  it("aceita uma planilha comum, que o leitor continua abrindo", async () => {
    const bytes = workbook(cell(1, "nome") + cell(2, "Cliente Exemplo"));

    expect(isSafeXlsxArchive(bytes)).toBe(true);
    const sheets = await readWorkbook(bytes);
    expect(JSON.stringify(sheets)).toContain("Cliente Exemplo");
  });

  it("recusa a planilha pequena que descompacta além do teto", () => {
    const bomb = workbook(cell(1, "a".repeat(2 * 1024 * 1024)));

    expect(bomb.length).toBeLessThan(64 * 1024);
    expect(isSafeXlsxArchive(bomb, 1024 * 1024)).toBe(false);
  });

  it("soma todas as partes do arquivo, não só a maior", () => {
    const parts = Array.from({ length: 4 }, (_, index) => ({
      data: Buffer.alloc(400 * 1024, 97),
      name: `xl/parte-${index}.xml`,
    }));

    expect(isSafeXlsxArchive(buildZip(parts), 1024 * 1024)).toBe(false);
    expect(isSafeXlsxArchive(buildZip(parts.slice(0, 2)), 1024 * 1024)).toBe(true);
  });

  it("não confia no tamanho declarado pelo próprio zip", () => {
    const bomb = workbook(cell(1, "a".repeat(2 * 1024 * 1024)));
    // Zera o tamanho descompactado declarado em todos os registros do diretório central.
    let cursor = bomb.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    while (cursor >= 0) {
      bomb.writeUInt32LE(1, cursor + 24);
      cursor = bomb.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), cursor + 4);
    }

    expect(isSafeXlsxArchive(bomb, 1024 * 1024)).toBe(false);
  });

  it("não confia no tamanho compactado declarado, que pode esconder o resto do fluxo", () => {
    const bomb = workbook(cell(1, "a".repeat(2 * 1024 * 1024)));
    // Diretório central diz que cada parte tem 2 bytes compactados: o resto ficaria fora da conta.
    let cursor = bomb.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    while (cursor >= 0) {
      bomb.writeUInt32LE(2, cursor + 20);
      cursor = bomb.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), cursor + 4);
    }

    expect(isSafeXlsxArchive(bomb, 1024 * 1024)).toBe(false);
  });

  it("recusa arquivo que não é zip ou está truncado", () => {
    const bytes = workbook(cell(1, "nome"));

    expect(isSafeXlsxArchive(Buffer.from("nome,email\nCliente,a@b.c"))).toBe(false);
    expect(isSafeXlsxArchive(bytes.subarray(0, bytes.length - 40))).toBe(false);
  });

  it("recusa método de compactação desconhecido", () => {
    const bytes = buildZip([{ data: Buffer.from("x"), name: "a.xml", stored: true }]);
    bytes.writeUInt16LE(12, bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10);

    expect(isSafeXlsxArchive(bytes)).toBe(false);
  });
});
