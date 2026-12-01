-- Lembretes avulsos passam a ser editáveis (inclusive cliente e repetição) e ganham mais
-- frequências de repetição, as mesmas das cobranças: quinzenal, bimestral, trimestral e semestral.

alter table public.manual_alerts
  drop constraint manual_alerts_recurrence_check,
  add constraint manual_alerts_recurrence_check
    check (
      recurrence in (
        'none', 'weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual'
      )
    );

-- A edição troca vínculo e regra de repetição. O cliente continua protegido pela FK composta
-- com o workspace; as policies de UPDATE já exigem o dono ativo do workspace.
grant update (client_id, recurrence) on table public.manual_alerts to authenticated;
