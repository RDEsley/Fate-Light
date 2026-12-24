import type { Metadata } from "next";

import { AccountShell } from "@/app/_components/account-shell";
import { Icon } from "@/components/ui/icon";
import { importSummary } from "@/features/import/summary";
import { countLabel } from "@/lib/text/count-label";
import { formatDateTimePtBr } from "@/features/mvp/format";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { ImportWorkbook } from "./import-workbook";

export const metadata: Metadata = { title: "Importar dados" };

export const runtime = "nodejs";
export const maxDuration = 30;

export default async function ImportPage() {
  const { supabase, workspaceId, workspaceTimezone } = await requireWorkspaceContext();
  const { data: jobs } = await supabase
    .from("import_jobs")
    .select("id,row_count,entity_counts,confirmed_at")
    .eq("workspace_id", workspaceId)
    .order("confirmed_at", { ascending: false })
    .limit(5);

  return (
    <AccountShell
      actions={
        <a className="button button--secondary" download href="/importar/modelo.csv">
          <Icon className="size-4" name="download" /> Baixar modelo
        </a>
      }
      description="Traga clientes e movimentos para o sistema com validação antes de gravar."
      title="Importar dados"
    >
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section className="panel-card">
          <div className="section-heading mb-6">
            <span className="section-heading__icon bg-brand-soft text-brand-strong">
              <Icon name="upload" />
            </span>
            <div>
              <h2>Importar planilha</h2>
              <p>O arquivo não fica guardado. Se algo falhar, nada é gravado.</p>
            </div>
          </div>
          <ImportWorkbook />
        </section>

        <aside className="space-y-5">
          <section className="panel-card">
            <h2 className="flex items-center gap-2 font-black">
              <Icon className="text-brand-strong size-4" name="info" /> Como preparar
            </h2>
            <ul className="import-tips">
              <li>Baixe o modelo e preencha uma linha por registro.</li>
              <li>Escreva o nome do cliente sempre igual: é ele que liga serviços e cobranças.</li>
              <li>Erros bloqueiam a planilha inteira. Avisos deixam importar.</li>
            </ul>
          </section>
          <section className="panel-card">
            <h2 className="flex items-center gap-2 font-black">
              <Icon className="text-brand-strong size-4" name="history" /> Últimas importações
            </h2>
            {jobs?.length ? (
              <ul className="import-history">
                {jobs.map((job) => (
                  <li key={job.id}>
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <strong>{countLabel(job.row_count, "registro", "registros")}</strong>
                      <span className="text-muted text-xs">
                        {formatDateTimePtBr(job.confirmed_at, workspaceTimezone)}
                      </span>
                    </span>
                    <small>
                      {importSummary(job.entity_counts)
                        .map(({ text }) => text)
                        .join(" · ")}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted mt-3 text-sm">Nenhuma importação confirmada ainda.</p>
            )}
          </section>
        </aside>
      </div>
    </AccountShell>
  );
}
