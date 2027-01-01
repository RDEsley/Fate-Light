/** Contas em centavos inteiros: nenhuma divisão sobra nem falta (ADR-0005, ADR-0044). */

/** `part / whole` de um valor em centavos, arredondado para baixo, sem ponto flutuante. */
export function shareCents(cents: number, part: number, whole: number) {
  if (whole <= 0) return 0;
  return Number((BigInt(cents) * BigInt(part)) / BigInt(whole));
}

/** `weight` é o valor sugerido: a referência para rearranjar o que não está travado. */
export type AllocationRow = { cents: number; id: string; locked: boolean; weight: number };

/**
 * Mantém os destinos travados e ajusta os outros a partir da sugestão. As linhas vêm em ordem de
 * prioridade: o que falta sai do fim ("Livre", depois objetivos e investimentos) e só chega às
 * contas por último; o que sobra vai para o fim.
 */
export function rebalance<Row extends AllocationRow>(total: number, rows: Row[]): Row[] {
  const open = rows.filter((row) => !row.locked);
  if (!open.length) return rows;
  const locked = rows.reduce((acc, row) => acc + (row.locked ? row.cents : 0), 0);
  let difference = Math.max(total - locked, 0) - open.reduce((acc, row) => acc + row.weight, 0);
  const next = new Map(open.map((row) => [row.id, row.weight]));
  for (const row of [...open].reverse()) {
    const cents = Math.max(row.weight + difference, 0);
    next.set(row.id, cents);
    difference -= cents - row.weight;
    if (difference === 0) break;
  }
  return rows.map((row) => ({ ...row, cents: next.get(row.id) ?? row.cents }));
}

/** Positivo: falta distribuir. Negativo: passou do total. */
export function remainingCents(total: number, rows: { cents: number }[]) {
  return total - rows.reduce((acc, row) => acc + row.cents, 0);
}

/** Percentual inteiro para exibir; o valor em centavos é sempre o que vale. */
export function percentOf(cents: number, total: number) {
  if (total <= 0) return 0;
  return Number((BigInt(Math.max(cents, 0)) * 200n + BigInt(total)) / (BigInt(total) * 2n));
}
