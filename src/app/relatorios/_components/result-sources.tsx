import { formatMetric, resultNouns } from "@/features/reports/metrics";
import type { ReportTemplate, StoredBreakdowns } from "@/features/reports/schema";

type Item = { label: string; value: number };

const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0, style: "percent" });

type HeadingTag = "h3" | "h4";

function ShareList({
  Heading,
  items,
  title,
}: {
  Heading: HeadingTag;
  items: Item[];
  title: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (!items.length || total <= 0) return null;
  const sorted = [...items].sort((a, b) => b.value - a.value).slice(0, 6);
  return (
    <section className="report-share">
      <Heading className="report-share__title">{title}</Heading>
      <ul>
        {sorted.map((item) => {
          const share = item.value / total;
          return (
            <li key={item.label}>
              <span className="report-share__label">{item.label}</span>
              <span aria-hidden="true" className="report-share__track">
                <span
                  className="report-share__bar"
                  style={{ width: `${Math.max(2, share * 100)}%` }}
                />
              </span>
              <span className="report-share__value">
                {formatMetric("conversions", item.value)} · {percent.format(share)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * "Onde estão os resultados": serviço, região ou produto que trouxe cada contato ou venda, e os
 * canais de contato. Cada linha traz número e porcentagem em texto; a barra só reforça.
 */
export function ResultSources({
  breakdowns,
  heading = "h3",
  template,
}: {
  breakdowns: StoredBreakdowns | null;
  /** Um nível abaixo do título da seção em que a divisão aparece. */
  heading?: HeadingTag;
  template: ReportTemplate;
}) {
  if (!breakdowns) return null;
  const nouns = resultNouns(template);
  const toItems = (items: { conversions?: number; label: string }[]) =>
    items
      .filter((item) => typeof item.conversions === "number")
      .map((item) => ({ label: item.label, value: item.conversions ?? 0 }));
  const groups = [
    { items: toItems(breakdowns.services), title: `${nouns.title} por serviço` },
    { items: toItems(breakdowns.regions), title: `${nouns.title} por região` },
    { items: toItems(breakdowns.products), title: `${nouns.title} por produto` },
    {
      items: breakdowns.channels.map((item) => ({ label: item.label, value: item.value })),
      title: "Por onde o cliente chegou",
    },
  ].filter((group) => group.items.some((item) => item.value > 0));
  if (!groups.length) {
    return (
      <p className="text-muted text-sm">
        O arquivo deste período não trouxe a divisão por serviço, região, produto ou canal.
      </p>
    );
  }
  return (
    <div className="report-shares">
      {groups.map((group) => (
        <ShareList Heading={heading} items={group.items} key={group.title} title={group.title} />
      ))}
    </div>
  );
}
