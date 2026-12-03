-- A conversão de lembrete em despesa saiu do app na v0.30.0 (ADR-0029, revisão de 2026-12-03):
-- a despesa nasce só por `create_expense_with_recurrence`. A função ficou sem chamador; tirá-la
-- fecha um caminho de escrita que ninguém mais usa nem testa pela interface.
drop function if exists public.convert_manual_alert_to_expense(
  uuid, text, text, numeric, date, text, text, uuid, text, boolean, uuid
);
