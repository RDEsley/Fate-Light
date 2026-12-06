"use client";

import { useState } from "react";

import { CheckboxField, classNames } from "@/components/ui/field";
import { DateField } from "@/components/ui/form-controls";

/**
 * Vencimento da cobrança com a saída "Sem data prevista" (ADR-0032), para valores que só serão
 * pagos quando algo acontecer, como a parcela que depende da aprovação do projeto. Marcar desliga
 * a data em vez de escondê-la: desmarcar devolve o que já tinha sido digitado.
 */
export function ChargeDueDateField({
  allowUndated = true,
  className,
  defaultUndated = false,
  defaultValue,
  onUndatedChange,
}: {
  /** Ciclo de serviço recorrente sempre tem data: é dela que sai o próximo ciclo. */
  allowUndated?: boolean;
  className?: string;
  defaultUndated?: boolean;
  defaultValue?: string;
  onUndatedChange?: (undated: boolean) => void;
}) {
  const [undated, setUndated] = useState(allowUndated && defaultUndated);

  return (
    <div className={classNames("grid content-start gap-2", className)}>
      <DateField
        defaultValue={defaultValue}
        disabled={undated}
        disabledPlaceholder="Sem data prevista"
        label="Vencimento"
        name="dueDate"
        required
      />
      {allowUndated ? (
        <CheckboxField
          defaultChecked={undated}
          name="noDueDate"
          onCheckedChange={(checked) => {
            setUndated(checked);
            onUndatedChange?.(checked);
          }}
        >
          Sem data prevista
          <span className="text-muted block text-xs">
            Fica pendente em Alertas, sem vencer, até ser paga ou ganhar uma data.
          </span>
        </CheckboxField>
      ) : null}
    </div>
  );
}
