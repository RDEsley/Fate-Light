import { MONEY_MAX_CENTS } from "@/features/mvp/money";

/**
 * Leitura de extrato bancário em OFX (o "Money/Quicken" que o Itaú e a maioria dos bancos
 * exportam). Roda no navegador: o extrato nunca sai do computador de quem usa; só as baixas
 * confirmadas vão ao servidor.
 */

export type StatementEntry = {
  /** Centavos inteiros; positivo é entrada, negativo é saída. */
  amountCents: number;
  /** Identificador da transação no banco, quando o arquivo traz. */
  bankId: string;
  /** Descrição como o banco escreveu, com espaços normalizados. */
  memo: string;
  /** Data do lançamento, `YYYY-MM-DD`. */
  postedOn: string;
};

export type StatementParseResult =
  | { entries: StatementEntry[]; ok: true; skipped: number }
  | { ok: false; reason: "empty" | "not-ofx" };

/** Teto do arquivo lido: um ano de extrato de conta PJ cabe com folga. */
export const maxStatementBytes = 2 * 1024 * 1024;

/**
 * O OFX 1.x (SGML) declara `CHARSET:1252` no cabeçalho e é assim que o Itaú exporta;
 * lido como UTF-8, "JOÃO" virava "JO�O" e o nome deixava de casar com o cliente.
 */
export function decodeStatement(bytes: ArrayBuffer) {
  const head = new TextDecoder("ascii").decode(bytes.slice(0, 1024)).toUpperCase();
  const legacy = /CHARSET:\s*(1252|ISO-?8859-1)/.test(head) && !/ENCODING="?UTF-8/.test(head);
  return new TextDecoder(legacy ? "windows-1252" : "utf-8").decode(bytes);
}

/**
 * Valor do OFX em centavos sem passar por ponto flutuante. O padrão usa ponto decimal,
 * mas há bancos que mandam vírgula ou separador de milhar; o último separador seguido de
 * uma ou duas casas é o decimal. Três casas ou mais depois dele é ambíguo e é recusado.
 */
export function parseOfxAmount(raw: string): number | null {
  const value = raw.trim().replace(/\s/g, "");
  const match = /^([+-]?)(\d[\d.,]*)$/.exec(value);
  if (!match) return null;
  const [, sign, body] = match;
  const lastSeparator = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));
  let whole = body;
  let fraction = "";
  if (lastSeparator >= 0) {
    const tail = body.slice(lastSeparator + 1);
    // "1.000" pode ser mil ou um real: no OFX valor inteiro vem sem separador, então
    // a dúvida é recusada em vez de virar um valor mil vezes errado.
    if (tail.length === 0 || tail.length > 2) return null;
    whole = body.slice(0, lastSeparator).replace(/[.,]/g, "");
    fraction = tail;
  }
  if (!/^\d+$/.test(whole) || (fraction && !/^\d+$/.test(fraction))) return null;
  const digits = `${whole}${fraction.padEnd(2, "0")}`.replace(/^0+(?=\d)/, "");
  if (digits.length > 15) return null;
  const cents = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(cents) || cents > MONEY_MAX_CENTS) return null;
  return sign === "-" ? -cents : cents;
}

/** `DTPOSTED` traz `YYYYMMDD`, às vezes seguido de hora e fuso; só o dia importa. */
export function parseOfxDate(raw: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(raw.trim());
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

function field(block: string, tag: string) {
  // SGML deixa a tag aberta (`<MEMO>texto`), XML fecha (`<MEMO>texto</MEMO>`).
  const match = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(block);
  return match ? match[1].trim() : "";
}

export function parseOfx(text: string): StatementParseResult {
  if (!/<OFX>/i.test(text)) return { ok: false, reason: "not-ofx" };
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  if (!blocks.length) return { ok: false, reason: "empty" };

  const entries: StatementEntry[] = [];
  let skipped = 0;
  for (const rawBlock of blocks) {
    const block = rawBlock.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0] ?? "";
    const amountCents = parseOfxAmount(field(block, "TRNAMT"));
    const postedOn = parseOfxDate(field(block, "DTPOSTED"));
    // Linha que não dá para ler com certeza fica de fora e é contada, nunca adivinhada.
    if (amountCents === null || amountCents === 0 || postedOn === null) {
      skipped += 1;
      continue;
    }
    const memo = [field(block, "NAME"), field(block, "MEMO")]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    entries.push({ amountCents, bankId: field(block, "FITID"), memo, postedOn });
  }
  return { entries, ok: true, skipped };
}

/** Forma de pagamento deduzida da descrição; sem pista clara, "Transferência". */
export function paymentMethodFromMemo(memo: string) {
  const text = memo.toUpperCase();
  if (/\bPIX\b/.test(text)) return "Pix";
  if (/\bBOLETO\b|\bCOBRAN[CÇ]A\b|\bLIQUIDA/.test(text)) return "Boleto";
  if (/\bCART[AÃ]O\b|\bCIELO\b|\bGETNET\b/.test(text)) return "Cartão";
  if (/\bDINHEIRO\b/.test(text)) return "Dinheiro";
  return "Transferência";
}
