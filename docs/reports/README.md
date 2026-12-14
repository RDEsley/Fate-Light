# Arquivo de relatório (schema JSON, versão 1)

O arquivo leva os números de um cliente, mês a mês, e, se quiser, os textos do relatório de um
período. Ele é importado em **Relatórios → Importar arquivo do relatório**, que mostra uma prévia
antes de gravar. Decisão e limites: [ADR-0038](../adr/0038-client-reports.md).

Exemplos completos: [serviço local](exemplo-servico-local.json) e
[e-commerce](exemplo-ecommerce.json).

## Regras gerais

- UTF-8, até 256 KB, um cliente por arquivo.
- Datas no formato `AAAA-MM-DD`. Mês começa no dia 1; semana começa na segunda-feira.
- Dinheiro em reais, como número (`1520.5`) ou texto com ponto (`"1520.50"`), com até duas casas.
  Nada de `R$`, vírgula decimal ou separador de milhar.
- Campo ausente ou `null` significa "não informado", não zero.
- Reimportar o mesmo período substitui os números dele; não duplica. A anotação interna feita no
  sistema é preservada.
- Um relatório já marcado como enviado nunca é alterado pela importação; os números do período
  são atualizados e a prévia avisa.

## Campos

| Campo            | Obrigatório | Descrição                                                                   |
| ---------------- | ----------- | --------------------------------------------------------------------------- |
| `schema_version` | sim         | Sempre `1`. Uma mudança incompatível cria a versão 2.                       |
| `client_key`     | sim         | Código do cliente definido em Resultados → Configuração (`a-z`, `0-9`, `-`). |
| `template`       | sim         | `local_service` (resultado = contato) ou `ecommerce` (resultado = venda).    |
| `currency`       | não         | Só `"BRL"`.                                                                 |
| `periods`        | sim         | Lista de até 36 períodos (pode ser vazia se houver `baseline` ou `report`). |
| `baseline`       | não         | Números de antes da gestão, para a comparação "antes da Fate".              |
| `report`         | não         | Textos do relatório de um período.                                          |

### `periods[]`

| Campo           | Tipo                 | Descrição                                                   |
| --------------- | -------------------- | ----------------------------------------------------------- |
| `kind`          | `"month"`/`"week"`   | Tipo do período.                                            |
| `start`         | data                 | Início do período, alinhado (dia 1 ou segunda-feira).       |
| `spend`         | dinheiro             | Investimento na plataforma de anúncios no período.          |
| `impressions`   | inteiro              | Impressões.                                                 |
| `clicks`        | inteiro              | Cliques.                                                    |
| `conversions`   | número (até 4 casas) | Contatos ou vendas (aceita fração de atribuição).           |
| `revenue`       | dinheiro             | Receita atribuída (e-commerce).                             |
| `channels`      | lista (até 10)       | `{ "label", "value" }`: por onde o cliente chegou.          |
| `top_services`  | lista (até 10)       | `{ "label", "conversions"?, "spend"?, "revenue"? }`.        |
| `top_regions`   | lista (até 10)       | Mesmo formato de `top_services`.                            |
| `top_products`  | lista (até 10)       | Mesmo formato de `top_services`.                            |

O fim do período é calculado; não é enviado. Custo por resultado, ROAS e taxa de cliques são
derivados na exibição e nunca vêm no arquivo.

### `baseline`

`start` e `end` (datas, `end >= start`) e os mesmos números de um período (`spend`,
`impressions`, `clicks`, `conversions`, `revenue`), somados no intervalo. Na tela, a linha de base
vira média mensal para comparar com um mês. Há no máximo uma por cliente; importar outra substitui.

### `report`

| Campo        | Descrição                                                                   |
| ------------ | --------------------------------------------------------------------------- |
| `period`     | `{ "kind", "start" }` do relatório.                                         |
| `highlight`  | Destaque do período, até 1200 caracteres.                                   |
| `actions`    | Até 20 `{ "front", "action", "result"? }`: frente, o que foi feito e efeito. |
| `next_steps` | Até 10 textos curtos.                                                       |

## Erros comuns

- `periods.0.start: O mês começa no dia 1 e a semana na segunda-feira.`
- `Período repetido no arquivo.`: o mesmo `kind` e `start` aparece duas vezes.
- `client_key` que não existe no workspace: a prévia não encontra o cliente.
