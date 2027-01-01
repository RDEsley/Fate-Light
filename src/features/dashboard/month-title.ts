const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

/** "janeiro", a partir do primeiro dia do mês em `YYYY-MM-DD`. */
export function monthTitle(month: string) {
  return monthName.format(new Date(`${month}T12:00:00.000Z`));
}
