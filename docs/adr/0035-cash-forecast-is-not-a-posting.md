# ADR-0035 — Previsão de caixa é projeção, não lançamento

Status: aceita em 2026-12-06.
Complementa: [ADR-0001](0001-financial-natures.md),
[ADR-0015](0015-client-states-and-service-lifecycle-experience.md),
[ADR-0027](0027-billing-day-across-short-months.md),
[ADR-0028](0028-billing-continuity-and-settled-records.md) e
[ADR-0032](0032-charges-without-due-date.md).

## Contexto

"Quanto vai entrar e sair nos próximos meses?" era respondido fora do sistema, numa planilha. O
banco não tem essa resposta pronta: a ADR-0028 mantém uma única cobrança pendente por serviço
recorrente e cria a seguinte só na quitação, e as despesas mensais seguem a mesma regra. Gravar
os ciclos futuros para somá-los criaria cobranças que ninguém pediu e quebraria a idempotência da
agenda.

## Decisão

- O painel mostra uma **previsão de caixa calculada na leitura**
  (`src/features/dashboard/forecast.ts`) para o restante do mês atual e os dois meses seguintes.
  Nada é gravado.
- **Entra** é a receita própria (ADR-0001 e ADR-0018) das cobranças pendentes que vencem no mês,
  mais os ciclos que os serviços recorrentes ativos ainda vão gerar, a partir do "próximo
  vencimento", com o preço promocional nos ciclos que restam da promoção e o dia da série da
  ADR-0027. Verba de mídia e repasse ficam de fora.
- **Sai** é o valor das despesas a pagar que vencem no mês, mais as ocorrências futuras de cada
  série mensal ativa, com o valor da ocorrência mais recente.
- Seguem as regras do banco para criar ciclo (`private.insert_service_cycle`): serviço pausado,
  encerrado, de venda única ou de cliente em lista negra/arquivado não projeta nada. A cobrança
  pendente de serviço pausado também fica fora, como em Alertas (ADR-0015).
- A projeção começa hoje. O que já venceu sem pagamento e as cobranças sem data (ADR-0032) não
  entram nos meses; aparecem à parte, como "fora da previsão", com link para a lista.
- Cada mês diz quanto do total "ainda não foi lançado", para separar estimativa de registro.

## Consequências

- A previsão muda sozinha quando o usuário quita, cancela, pausa ou edita um serviço: não há
  dados próprios a sincronizar nem a corrigir.
- Reajuste anual (`next_adjustment_date`) continua sendo só um lembrete e não altera os valores
  projetados; quem reajusta edita o serviço, e a previsão acompanha.
- Um ciclo calculado para uma data já passada (cliente atrasado, ciclo seguinte ainda não criado)
  não é contado: ele só existe depois que o atrasado for pago.

## Alternativas consideradas

- Gravar as cobranças futuras como pendentes: contraria a ADR-0028 e encheria Cobranças, Alertas e
  o WhatsApp de cobranças que ainda não existem.
- Tabela ou view de projeção no banco: duplicaria no SQL as regras de série e promoção que já
  estão na aplicação, sem ganho para um cálculo que roda numa página só.

## Verificação

Vitest `dashboard-forecast.test.ts` (mês curto, promoção, adicional como repasse, pausado, lista
negra, atraso, sem data e séries de despesa).
