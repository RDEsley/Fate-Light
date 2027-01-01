import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccountShell } from "@/app/_components/account-shell";
import { MvpStatusMessage } from "@/app/_components/mvp-status-message";
import { EmptyState } from "@/components/ui/empty-state";
import { FormPanel } from "@/components/ui/form-panel";
import { Icon } from "@/components/ui/icon";
import { formatCurrency, isoDateInTimeZone } from "@/features/mvp/format";
import { loadProductSummaries } from "@/features/products/load";
import { productKindLabel, productStatusLabel } from "@/features/products/product";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { countLabel } from "@/lib/text/count-label";

import { ProductForm } from "./product-form";
import { RevenueForm } from "./revenue-form";

export const metadata: Metadata = { title: "Produtos próprios" };

const statusOrder = ["active", "paused", "ended"];

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; status?: string; undo?: string }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const today = isoDateInTimeZone(context.workspaceTimezone);
  const { error, products } = await loadProductSummaries(context, today);
  const sorted = [...products].sort(
    (left, right) => statusOrder.indexOf(left.status) - statusOrder.indexOf(right.status),
  );
  const open = products.filter((product) => product.status !== "ended");
  const creating = parameters.action === "new" || (!error && !products.length);

  return (
    <AccountShell
      actions={
        <div className="flex flex-wrap gap-2">
          {open.length ? (
            <Link
              className="button button--secondary"
              href={"/produtos?action=receipt#registrar" as Route}
            >
              <Icon className="size-4" name="receipt" /> Registrar recebimento
            </Link>
          ) : null}
          <Link className="button button--primary" href={"/produtos?action=new#novo" as Route}>
            <Icon className="size-4" name="plus" /> Novo produto
          </Link>
        </div>
      }
      description="O que a sua empresa criou e que gera receita para ela: sistemas, aplicativos, cursos."
      title="Produtos próprios"
    >
      <MvpStatusMessage status={parameters.status} />
      {error ? (
        <p className="feedback-banner feedback-banner--error" role="alert">
          Não foi possível carregar os produtos agora. Recarregue a página.
        </p>
      ) : null}
      {parameters.action === "receipt" && open.length ? (
        <FormPanel
          className="mb-4"
          defaultOpen
          description="Já entra como pago, no painel e no extrato"
          icon="receipt"
          id="registrar"
          title="Registrar recebimento"
        >
          <RevenueForm products={open.map(({ id, name }) => ({ id, name }))} today={today} />
        </FormPanel>
      ) : null}
      {creating ? (
        <FormPanel
          className="mb-4"
          defaultOpen
          description="A empresa é a dona: ela não precisa ser cadastrada como cliente"
          icon="plus"
          id="novo"
          title="Novo produto"
        >
          <ProductForm />
        </FormPanel>
      ) : null}
      {!error && !products.length ? (
        <EmptyState icon="briefcase" title="Nenhum produto cadastrado">
          Cadastre o sistema, aplicativo ou curso da sua empresa e registre o valor quando o
          dinheiro cair.
        </EmptyState>
      ) : null}
      <ul className="product-grid">
        {sorted.map((product) => (
          <li className="panel-card product-card" key={product.id}>
            <div className="product-card__head">
              <span className="product-card__icon">
                <Icon className="size-5" name="briefcase" />
              </span>
              <div>
                <h2>
                  <Link className="product-card__link" href={`/produtos/${product.id}` as Route}>
                    {product.name}
                  </Link>
                </h2>
                <p>{productKindLabel(product.kind)}</p>
              </div>
              <span className="product-status" data-status={product.status}>
                {productStatusLabel(product.status)}
              </span>
            </div>
            <dl className="product-card__facts">
              <div>
                <dt>Receita total</dt>
                <dd data-financial-value>
                  {formatCurrency(product.summary.totalRevenueCents / 100)}
                </dd>
              </div>
              <div>
                <dt>Resultado</dt>
                <dd
                  className={product.summary.resultCents < 0 ? "text-negative" : "text-positive"}
                  data-financial-value
                >
                  {formatCurrency(product.summary.resultCents / 100)}
                </dd>
              </div>
              <div>
                <dt>
                  {product.summary.averageMonths
                    ? `Média de ${countLabel(product.summary.averageMonths, "mês", "meses")}`
                    : "Média mensal"}
                </dt>
                <dd data-financial-value>
                  {product.summary.averageCents === null
                    ? "Sem mês fechado"
                    : formatCurrency(product.summary.averageCents / 100)}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </AccountShell>
  );
}
