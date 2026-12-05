import Link from "next/link";

import { CheckboxField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import type { ActionState } from "@/lib/forms/action-state";

/**
 * Cadastros parecidos encontrados ao salvar. A lista abre cada cliente em outra aba, para
 * conferir sem perder o que foi digitado; marcar a caixa e salvar de novo confirma que é
 * outro cadastro.
 */
export function DuplicateWarning({
  duplicates,
  subject,
}: {
  duplicates: ActionState["duplicates"];
  subject: "cliente" | "empresa";
}) {
  if (!duplicates?.length) return null;
  return (
    <section
      aria-labelledby="duplicate-warning-title"
      className="bg-warning-soft grid gap-3 rounded-2xl p-4 text-sm"
      role="status"
    >
      <p className="flex items-center gap-2 font-bold" id="duplicate-warning-title">
        <Icon className="text-warning size-4" name="alert" />
        Pode ser {subject === "cliente" ? "um cliente" : "uma empresa"} que já está cadastrado
      </p>
      <ul className="grid gap-1.5">
        {duplicates.map((match) => (
          <li key={`${match.clientId}-${match.label}`}>
            <Link
              className="text-brand-strong font-semibold hover:underline"
              href={`/clientes/${match.clientId}`}
              rel="noopener"
              target="_blank"
            >
              {match.label}
            </Link>
            <span className="text-muted"> · {match.reasons.join(", ")}</span>
          </li>
        ))}
      </ul>
      <CheckboxField name="allowDuplicate">
        Conferi: é {subject === "cliente" ? "outro cliente" : "outra empresa"}, pode salvar mesmo
        assim.
      </CheckboxField>
    </section>
  );
}
