import {
  decodeStatement,
  parseOfx,
  parseOfxAmount,
  parseOfxDate,
  paymentMethodFromMemo,
} from "@/features/reconciliation/ofx";

// Extrato fictício no formato que o Itaú exporta: OFX 1.0 (SGML), tags abertas e CHARSET 1252.
const itauStatement = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>BRL
<BANKTRANLIST>
<DTSTART>20261201
<DTEND>20261204
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261204100000[-03:EST]
<TRNAMT>1000.00
<FITID>20261204001
<MEMO>PIX TRANSF JOÃO TESTE04/12
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261203
<TRNAMT>-35.50
<FITID>20261203001
<MEMO>TAR PACOTE
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261302
<TRNAMT>10.00
<FITID>invalida
<MEMO>DATA IMPOSSIVEL
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

function windows1252(text: string) {
  // Os caracteres do teste estão todos em Latin-1, que coincide com o 1252 nesse trecho.
  return Uint8Array.from([...text].map((char) => char.charCodeAt(0))).buffer;
}

describe("leitura do OFX", () => {
  it("lê o extrato do Itaú em 1252 sem estragar acentos", () => {
    const text = decodeStatement(windows1252(itauStatement));
    expect(text).toContain("JOÃO");
    const parsed = parseOfx(text);
    expect(parsed).toEqual({
      entries: [
        {
          amountCents: 100_000,
          bankId: "20261204001",
          memo: "PIX TRANSF JOÃO TESTE04/12",
          postedOn: "2026-12-04",
        },
        { amountCents: -3_550, bankId: "20261203001", memo: "TAR PACOTE", postedOn: "2026-12-03" },
      ],
      ok: true,
      // A data 13/02 não existe: a linha é contada e ignorada, nunca adivinhada.
      skipped: 1,
    });
  });

  it("lê também o OFX em XML, com tags fechadas e UTF-8", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><OFX><BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261110</DTPOSTED><TRNAMT>250.5</TRNAMT><FITID>A1</FITID><NAME>MARIA</NAME><MEMO>PIX RECEBIDO</MEMO></STMTTRN></BANKTRANLIST></OFX>`;
    const parsed = parseOfx(decodeStatement(new TextEncoder().encode(xml).buffer));
    expect(parsed.ok && parsed.entries).toEqual([
      { amountCents: 25_050, bankId: "A1", memo: "MARIA PIX RECEBIDO", postedOn: "2026-11-10" },
    ]);
  });

  it("recusa o que não é OFX ou não tem lançamentos", () => {
    expect(parseOfx("data;valor\n04/12;1000")).toEqual({ ok: false, reason: "not-ofx" });
    expect(parseOfx("<OFX><BANKTRANLIST></BANKTRANLIST></OFX>")).toEqual({
      ok: false,
      reason: "empty",
    });
  });
});

describe("valor do OFX em centavos", () => {
  it("converte sem ponto flutuante", () => {
    expect(parseOfxAmount("1000.00")).toBe(100_000);
    expect(parseOfxAmount("0.10")).toBe(10);
    expect(parseOfxAmount("10.5")).toBe(1_050);
    expect(parseOfxAmount("-35.50")).toBe(-3_550);
    expect(parseOfxAmount("+42")).toBe(4_200);
    expect(parseOfxAmount("27096.77")).toBe(2_709_677);
  });

  it("aceita vírgula decimal e separador de milhar", () => {
    expect(parseOfxAmount("1000,00")).toBe(100_000);
    expect(parseOfxAmount("1.234,56")).toBe(123_456);
    expect(parseOfxAmount("1,234.56")).toBe(123_456);
  });

  it("recusa o ambíguo em vez de errar por mil", () => {
    expect(parseOfxAmount("1.000")).toBeNull();
    expect(parseOfxAmount("10.")).toBeNull();
    expect(parseOfxAmount("abc")).toBeNull();
    expect(parseOfxAmount("")).toBeNull();
    expect(parseOfxAmount("1e3")).toBeNull();
    expect(parseOfxAmount("99999999999999999")).toBeNull();
  });
});

describe("data e forma de pagamento", () => {
  it("lê a data do lançamento e recusa data impossível", () => {
    expect(parseOfxDate("20261204")).toBe("2026-12-04");
    expect(parseOfxDate("20240229120000[-3:BRT]")).toBe("2024-02-29");
    expect(parseOfxDate("20260229")).toBeNull();
    expect(parseOfxDate("2026-12-04")).toBeNull();
  });

  it("deduz a forma de pagamento da descrição", () => {
    expect(paymentMethodFromMemo("PIX TRANSF MARIA")).toBe("Pix");
    expect(paymentMethodFromMemo("TED 341.1234 EMPRESA")).toBe("Transferência");
    expect(paymentMethodFromMemo("LIQUIDACAO BOLETO")).toBe("Boleto");
    expect(paymentMethodFromMemo("DEP DINHEIRO")).toBe("Dinheiro");
    expect(paymentMethodFromMemo("CREDITO CIELO")).toBe("Cartão");
    expect(paymentMethodFromMemo("")).toBe("Transferência");
  });
});
