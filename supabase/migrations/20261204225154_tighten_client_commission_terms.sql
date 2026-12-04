-- A restrição anterior aceitava limite sem percentual: com um dos dois nulo, o segundo ramo do
-- OR dava NULL, e CHECK trata NULL como aprovado. A comparação entre os "is null" é sempre
-- verdadeiro ou falso, então "os dois ou nenhum" passa a valer de fato.
alter table public.clients
  drop constraint clients_commission_terms_check,
  add constraint clients_commission_terms_check check (
    (commission_threshold is null) = (commission_rate is null)
    and (
      commission_threshold is null
      or (commission_threshold >= 0 and commission_rate > 0 and commission_rate <= 100)
    )
  );
