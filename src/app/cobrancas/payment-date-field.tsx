"use client";

import { useState } from "react";

import { DateField } from "@/components/ui/form-controls";
import { useWorkspaceTimeZone, workspaceToday } from "@/components/ui/workspace-time-zone";

/**
 * Data em que o dinheiro entrou ou saiu. Começa em hoje — o caso comum continua a um
 * clique —, mas quem registra com atraso corrige o dia e a receita cai no mês certo.
 * "Hoje" é o do fuso da empresa, o mesmo que o servidor usa para recusar data futura.
 */
export function PaymentDateField() {
  const timeZone = useWorkspaceTimeZone();
  const [today] = useState(() => workspaceToday(timeZone));

  return (
    <DateField
      defaultValue={today}
      hint="Quando o dinheiro de fato entrou ou saiu. Datas futuras não são aceitas."
      label="Data do pagamento"
      name="paidOn"
      required
    />
  );
}
