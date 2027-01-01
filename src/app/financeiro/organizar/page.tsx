import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { isoDateInTimeZone } from "@/features/mvp/format";
import { persistedToCents } from "@/features/mvp/money";
import { loadPlanning } from "@/features/planning/load";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { AllocationEditor } from "./allocation-editor";

export const metadata: Metadata = { title: "Organizar meu dinheiro" };

export default async function OrganizePage({
  searchParams,
}: {
  searchParams: Promise<{ valor?: string }>;
}) {
  const [parameters, context] = await Promise.all([searchParams, requireWorkspaceContext()]);
  const planning = await loadPlanning(context, isoDateInTimeZone(context.workspaceTimezone));
  if (!planning.error && !planning.started) redirect("/financeiro" as Route);
  const available = Math.max(planning.position?.availableCents ?? 0, 0);
  // `?valor=` chega do recebimento que acabou de cair; nunca passa do que está disponível.
  const wanted = /^\d{1,12}(\.\d{1,2})?$/.test(parameters.valor ?? "")
    ? persistedToCents(parameters.valor)
    : null;

  return (
    <AccountShell
      actions={
        <Link className="button button--ghost" href={"/financeiro" as Route}>
          <Icon className="size-4" name="arrow-left" /> Planejamento
        </Link>
      }
      description="Veja a sugestão, ajuste como quiser e confirme. Nada é pago automaticamente."
      title="Organizar meu dinheiro"
    >
      {planning.error ? (
        <p className="feedback-banner feedback-banner--error" role="alert">
          Não foi possível carregar o planejamento agora. Recarregue a página.
        </p>
      ) : available ? (
        <AllocationEditor
          availableCents={available}
          initialCents={wanted ? Math.min(wanted, available) : available}
          input={planning.input}
          requestId={crypto.randomUUID()}
        />
      ) : (
        <EmptyState icon="wallet" title="Nada disponível para separar">
          Tudo que há na conta já tem destino ou é de clientes. Registre um recebimento ou confira o
          saldo no Planejamento.
        </EmptyState>
      )}
    </AccountShell>
  );
}
