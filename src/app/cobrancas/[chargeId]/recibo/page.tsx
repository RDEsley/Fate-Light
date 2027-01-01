import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { PrintButton } from "@/components/ui/print-button";
import { formatDatePtBr } from "@/features/mvp/format";
import { identifierSchema } from "@/features/mvp/schemas";
import { centsToDisplay } from "@/features/mvp/money";
import { buildReceipt } from "@/features/receipts/receipt";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

export const metadata: Metadata = { robots: { index: false }, title: "Recibo" };

/**
 * Recibo de uma cobrança paga, pronto para imprimir ou salvar em PDF. Mostra o total que o
 * cliente pagou; a divisão entre receita própria e repasse é assunto interno e não aparece.
 */
export default async function ReceiptPage({ params }: { params: Promise<{ chargeId: string }> }) {
  const [{ chargeId }, context] = await Promise.all([params, requireWorkspaceContext()]);
  const id = identifierSchema.safeParse(chargeId);
  if (!id.success) notFound();

  const [{ data: charge, error }, { data: issuer }] = await Promise.all([
    context.supabase
      .from("charges")
      .select(
        "id, client_id, description, gross_total, paid_at, payment_method, status, clients(name, tax_id), client_entities(display_name, legal_name, tax_id)",
      )
      .eq("workspace_id", context.workspaceId)
      .eq("id", id.data)
      .maybeSingle(),
    context.supabase
      .from("workspace_settings")
      .select(
        "legal_name, trade_name, tax_id, address_line1, address_line2, address_district, address_city, address_region, postal_code",
      )
      .eq("workspace_id", context.workspaceId)
      .maybeSingle(),
  ]);
  if (error) throw new Error("Não foi possível carregar o recibo.");
  // Receita de produto próprio não tem um cliente a quem dar recibo.
  const receipt = charge?.client_id
    ? buildReceipt(charge, issuer, context.workspaceName, context.workspaceTimezone)
    : null;
  if (!receipt) notFound();

  return (
    <main className="report-print">
      <div className="report-print__toolbar">
        <Link className="button button--secondary" href={`/cobrancas?focus=${id.data}` as Route}>
          <Icon className="size-4" name="arrow-left" /> Voltar à cobrança
        </Link>
        <p className="text-muted text-sm">
          Confira os dados antes de enviar.
          {receipt.issuer.taxId ? null : (
            <>
              {" "}
              Seu CNPJ ou CPF ainda não aparece:{" "}
              <Link
                className="text-brand-strong font-bold underline underline-offset-2"
                href="/configuracoes/empresa"
              >
                complete os dados da empresa
              </Link>
              .
            </>
          )}
        </p>
        <PrintButton />
      </div>
      <article aria-labelledby="receipt-title" className="report-page receipt">
        <header className="report-sheet__header">
          <div>
            <p className="report-sheet__client">{receipt.issuer.name}</p>
            {receipt.issuer.taxId ? (
              <p className="receipt__muted">CNPJ/CPF {receipt.issuer.taxId}</p>
            ) : null}
            {receipt.issuer.address ? (
              <p className="receipt__muted">{receipt.issuer.address}</p>
            ) : null}
          </div>
          <p className="report-sheet__period">
            Recibo nº {receipt.number}
            <span>{formatDatePtBr(receipt.paidOn)}</span>
          </p>
        </header>

        <div className="receipt__headline">
          <h1 className="report-sheet__title" id="receipt-title">
            Recibo de pagamento
          </h1>
          <p className="receipt__amount">{centsToDisplay(receipt.amountCents)}</p>
        </div>

        <p className="receipt__statement">
          Recebemos de <strong>{receipt.payer.name}</strong>
          {receipt.payer.taxId ? `, CNPJ/CPF ${receipt.payer.taxId},` : ""} o valor de{" "}
          <strong>{centsToDisplay(receipt.amountCents)}</strong>, referente a{" "}
          <strong>{receipt.description}</strong>.
        </p>

        <dl className="receipt__facts">
          <div>
            <dt>Pago em</dt>
            <dd>{formatDatePtBr(receipt.paidOn)}</dd>
          </div>
          {receipt.paymentMethod ? (
            <div>
              <dt>Forma de pagamento</dt>
              <dd>{receipt.paymentMethod}</dd>
            </div>
          ) : null}
        </dl>

        <div className="receipt__signature">
          <span>{receipt.issuer.name}</span>
        </div>
        <footer className="report-sheet__footer">
          Este recibo comprova o pagamento e não substitui a nota fiscal.
        </footer>
      </article>
    </main>
  );
}
