# ADR-0039 — Lembrete de envio de relatório derivado

Status: aceita em 2026-12-14.
Relacionadas: [ADR-0027](0027-billing-day-across-short-months.md),
[ADR-0038](0038-client-reports.md).

## Contexto

O relatório mensal costuma ir junto com a cobrança: o cliente recebe o resultado um pouco antes de
pagar. Esquecer um envio só aparecia quando o cliente perguntava. O lembrete precisa seguir o
vencimento de cada cliente, valer também para quem recebe por dia fixo ou toda semana, e sumir
sozinho quando o relatório sai.

## Decisão

- O lembrete é calculado a cada leitura em `getAttentionItems` (fonte `report`), a partir de
  `client_report_settings`, dos serviços e cobranças recorrentes e dos relatórios do período.
  Nada é gravado em `manual_alerts`.
- Configuração por cliente: frequência (`off`, `monthly`, `weekly`), âncora (`billing`,
  `day_of_month`, `weekday`), dia do mês, dia da semana ISO e antecedência (0 a 15 dias, padrão 1).
  Semanal só combina com dia da semana; mensal, com vencimento ou dia fixo (checks no banco).
- Mensal pelo vencimento: o relatório do mês M é lembrado na data da cobrança recorrente que vence
  em M+1, menos a antecedência. Sem cobrança naquele mês, usa o dia da série limitado ao fim do
  mês (ADR-0027). Sem nenhuma cobrança recorrente, cai no dia fixo (padrão 5) e a tela avisa.
- Semanal: o relatório da semana é lembrado no dia escolhido da semana seguinte, menos a
  antecedência.
- Só períodos encerrados geram lembrete, no máximo os dois últimos, e nenhum anterior à ativação
  (`reminder_active_from`) além do imediatamente anterior. Ligar o lembrete ou mudar a frequência
  redefine a ativação; editar a antecedência não traz de volta períodos antigos.
- O lembrete some quando o relatório do período está `sent`. Cliente fora de `active`, arquivado
  ou com todos os serviços pausados não gera lembrete.
- O item leva ao relatório existente ou abre o rascunho já no cliente e no período certos. Se as
  tabelas ainda não existirem (app publicado antes da migration), a central segue sem estes itens.

## Alternativas consideradas

- Materializar em `manual_alerts` por rotina agendada: exigiria job, idempotência e limpeza quando
  o relatório é enviado ou a configuração muda; um alerta gravado também ficaria desatualizado ao
  mudar o vencimento.
- Lembrete fixo para todos no mesmo dia: simples, mas ignora que cada cliente paga num dia.

## Consequências

- Mudar vencimento, pausar serviço ou marcar como enviado reflete no próximo carregamento, sem
  migração de dados.
- O custo é uma consulta extra por carregamento da central, restrita aos clientes com lembrete
  ligado e a uma janela de cobranças de 75 dias antes a 45 depois.
- Lembretes não têm adiamento próprio; "Desfazer" o envio devolve o lembrete.

## Verificação

- Vitest: âncora pelo vencimento, dia da série em mês curto, dia fixo de reserva, semanal,
  ativação, enviado oculto, cliente pausado ou inativo e o item na central com os dados do modo
  visitante.
