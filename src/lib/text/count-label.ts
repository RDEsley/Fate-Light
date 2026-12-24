/** "1 cobrança", "1.250 cobranças": número com o nome do que ele conta, no singular ou no plural. */
export function countLabel(count: number, singular: string, plural: string) {
  return `${count.toLocaleString("pt-BR")} ${count === 1 ? singular : plural}`;
}
