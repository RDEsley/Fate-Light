import { inflateRawSync } from "node:zlib";

/**
 * Um .xlsx é um zip: 4 MB compactados podem virar vários GB de XML e derrubar a função no
 * leitor da planilha. Antes de ler, o arquivo é descompactado de verdade, descartando o
 * resultado, com teto de bytes; o tamanho declarado no zip não basta, porque pode mentir.
 */
export const maxXlsxUncompressedBytes = 64 * 1024 * 1024;
const maxXlsxEntries = 512;

const endOfCentralDirectory = 0x06054b50;
const centralDirectoryEntry = 0x02014b50;
const localFileHeader = 0x04034b50;

function findEndOfCentralDirectory(bytes: Buffer) {
  // O registro final tem 22 bytes mais um comentário de até 64 KB.
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= lowest; offset--) {
    if (bytes.readUInt32LE(offset) === endOfCentralDirectory) return offset;
  }
  return -1;
}

/** `true` quando o zip é legível e o conteúdo descompactado cabe no teto. */
export function isSafeXlsxArchive(bytes: Buffer, limit = maxXlsxUncompressedBytes) {
  try {
    const end = findEndOfCentralDirectory(bytes);
    if (end < 0) return false;
    const entries = bytes.readUInt16LE(end + 10);
    let cursor = bytes.readUInt32LE(end + 16);
    if (entries === 0xffff || cursor === 0xffffffff || entries > maxXlsxEntries) return false;

    let remaining = limit;
    for (let index = 0; index < entries; index++) {
      if (bytes.readUInt32LE(cursor) !== centralDirectoryEntry) return false;
      const method = bytes.readUInt16LE(cursor + 10);
      const compressedSize = bytes.readUInt32LE(cursor + 20);
      const localOffset = bytes.readUInt32LE(cursor + 42);
      const nameLength = bytes.readUInt16LE(cursor + 28);
      const extraLength = bytes.readUInt16LE(cursor + 30);
      const commentLength = bytes.readUInt16LE(cursor + 32);
      // Zip64 marca tamanhos com 0xffffffff; planilha legítima deste porte nunca precisa dele.
      if (compressedSize === 0xffffffff || localOffset === 0xffffffff) return false;
      if (bytes.readUInt32LE(localOffset) !== localFileHeader) return false;

      const dataStart =
        localOffset +
        30 +
        bytes.readUInt16LE(localOffset + 26) +
        bytes.readUInt16LE(localOffset + 28);
      const data = bytes.subarray(dataStart, dataStart + compressedSize);
      if (data.length !== compressedSize) return false;

      let produced: number;
      if (method === 0) produced = compressedSize;
      else if (method === 8) {
        // Estoura com RangeError assim que passa do que ainda resta do teto.
        produced = inflateRawSync(data, { maxOutputLength: Math.max(remaining, 1) }).length;
      } else return false;

      remaining -= produced;
      if (remaining < 0) return false;
      cursor += 46 + nameLength + extraLength + commentLength;
    }
    return true;
  } catch {
    return false;
  }
}
