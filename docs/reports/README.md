# Arquivo de relatório (schema JSON, versão 2)

O arquivo leva os números de um cliente, período a período, e, se quiser, os textos do relatório
de um período. Ele entra de dois jeitos, com as mesmas regras:

- pela tela, em **Relatórios → Importar arquivo do relatório**, que mostra uma prévia antes de
  gravar;
- pela API, com uma chave do workspace (ver [API](#api)).

Decisões e limites: [ADR-0038](../adr/0038-client-reports.md) (relatórios) e
[ADR-0040](../adr/0040-workspace-api-keys.md) (chaves de API).

Exemplos completos: [serviço local](exemplo-servico-local.json) e
[e-commerce](exemplo-ecommerce.json).

## Regras gerais

- UTF-8, até 256 KB, um cliente por arquivo.
- Datas no formato `AAAA-MM-DD`. Mês começa no dia 1; semana começa na segunda-feira; ciclo começa
  no dia de ciclo do cliente.
- Dinheiro em reais, como número (`1520.5`) ou texto com ponto (`"1520.50"`), com até duas casas.
  Nada de `R$`, vírgula decimal ou separador de milhar.
- Campo ausente ou `null` significa "não informado", não zero.
- Reimportar o mesmo período substitui os números dele; não duplica. A anotação interna feita no
  sistema é preservada.
- Um relatório já marcado como enviado nunca tem os textos alterados pela importação; os números
  do período são atualizados e a resposta avisa (`report_locked`).

## Versões

| Versão | Situação | O que muda                                               |
| ------ | -------- | -------------------------------------------------------- |
| `2`    | atual    | Acrescenta o período `cycle` (ciclo de cobrança).        |
| `1`    | aceita   | Só `month` e `week`. Arquivo `1` com `cycle` é recusado. |

## Ciclo de cobrança (`kind: "cycle"`)

Para cliente acompanhado pela fatura, não pelo mês civil. O ciclo começa no **dia de ciclo** do
cliente (1 a 28, definido em Resultados → Configuração de relatórios) e termina na véspera do
mesmo dia no mês seguinte: com dia 14, o ciclo de `2026-11-14` vai de 14/11/2026 a 13/12/2026.

- `start` é o primeiro dia do ciclo e precisa cair no dia de ciclo do cliente. Ciclo de outro dia
  é recusado (na tela, pela prévia; na API, com `cycle_mismatch`).
- Todos os ciclos de um arquivo começam no mesmo dia do mês.
- O dia vai até 28 para todo mês ter o dia de início; o ciclo nunca encolhe em fevereiro.
- Trocar o dia de ciclo do cliente não altera ciclos já gravados; só os novos seguem o dia atual.

## Campos

| Campo            | Obrigatório | Descrição                                                                    |
| ---------------- | ----------- | ---------------------------------------------------------------------------- |
| `schema_version` | sim         | `2` (ou `1`, sem ciclo).                                                     |
| `client_key`     | sim         | Código do cliente definido em Resultados → Configuração (`a-z`, `0-9`, `-`). |
| `template`       | sim         | `local_service` (resultado = contato) ou `ecommerce` (resultado = venda).    |
| `currency`       | não         | Só `"BRL"`.                                                                  |
| `periods`        | sim         | Lista de até 36 períodos (pode ser vazia se houver `baseline` ou `report`).  |
| `baseline`       | não         | Números de antes da gestão, para a comparação "antes da gestão".             |
| `report`         | não         | Textos do relatório de um período.                                           |

### `periods[]`

| Campo          | Tipo                         | Descrição                                                 |
| -------------- | ---------------------------- | --------------------------------------------------------- |
| `kind`         | `"month"`/`"week"`/`"cycle"` | Tipo do período.                                          |
| `start`        | data                         | Início do período (dia 1, segunda-feira ou dia de ciclo). |
| `spend`        | dinheiro                     | Investimento na plataforma de anúncios no período.        |
| `impressions`  | inteiro                      | Impressões.                                               |
| `clicks`       | inteiro                      | Cliques.                                                  |
| `conversions`  | número (até 4 casas)         | Contatos ou vendas (aceita fração de atribuição).         |
| `revenue`      | dinheiro                     | Receita atribuída (e-commerce).                           |
| `channels`     | lista (até 10)               | `{ "label", "value" }`: por onde o cliente chegou.        |
| `top_services` | lista (até 10)               | `{ "label", "conversions"?, "spend"?, "revenue"? }`.      |
| `top_regions`  | lista (até 10)               | Mesmo formato de `top_services`.                          |
| `top_products` | lista (até 10)               | Mesmo formato de `top_services`.                          |

O fim do período é calculado; não é enviado. Custo por resultado, ROAS e taxa de cliques são
derivados na exibição e nunca vêm no arquivo.

### `baseline`

`start` e `end` (datas, `end >= start`) e os mesmos números de um período (`spend`,
`impressions`, `clicks`, `conversions`, `revenue`), somados no intervalo. Na tela, a linha de base
vira média mensal para comparar com um mês. Há no máximo uma por cliente; importar outra substitui.

### `report`

| Campo        | Descrição                                                                    |
| ------------ | ---------------------------------------------------------------------------- |
| `period`     | `{ "kind", "start" }` do relatório (`cycle` só na versão 2).                 |
| `highlight`  | Destaque do período, até 1200 caracteres.                                    |
| `actions`    | Até 20 `{ "front", "action", "result"? }`: frente, o que foi feito e efeito. |
| `next_steps` | Até 10 textos curtos.                                                        |

## Erros comuns no arquivo

- `periods.0.start: O mês começa no dia 1, a semana na segunda-feira e o ciclo num dia de 1 a 28.`
- `Período repetido no arquivo.`: o mesmo `kind` e `start` aparece duas vezes.
- `O ciclo só existe no formato 2.`: arquivo com `schema_version: 1` e `kind: "cycle"`.
- `Todos os ciclos do arquivo começam no mesmo dia do mês.`
- `client_key` que não existe no workspace: a prévia não encontra o cliente (na API, `not_found`).

## API

Para o agente enviar o relatório sem usar a tela. A chave é criada em **Configurações → Chaves
de API** e aparece uma única vez; ela age no workspace em que foi criada, em nome de quem a
criou (que precisa continuar dono ativo do workspace). Revogar é imediato e definitivo.

- Autenticação: `Authorization: Bearer <chave>` em toda chamada.
- Limite: 60 chamadas por hora por chave (o envio do PDF conta uma vez). Passou, `429`.
- Respostas em JSON, sem cache (`Cache-Control: no-store`). Erro sempre no formato
  `{ "code": "...", "message": "..." }`, sem detalhe interno.

| Código HTTP | `code`                   | Quando                                                      |
| ----------- | ------------------------ | ----------------------------------------------------------- |
| 400         | `invalid_json`           | Corpo não é JSON válido.                                    |
| 400         | `missing_file`           | Envio do PDF sem o campo `file`.                            |
| 401         | `unauthorized`           | Chave ausente, inválida, revogada ou de dono que saiu.      |
| 404         | `not_found`              | `client_key` ou relatório fora do workspace da chave.       |
| 409         | `cycle_mismatch`         | Ciclo que não começa no dia de ciclo do cliente.            |
| 413         | `too_large`              | JSON acima de 256 KB ou PDF acima de 4 MB.                  |
| 415         | `unsupported_media_type` | Importação sem `Content-Type: application/json`.            |
| 415         | `not_pdf`                | Arquivo que não é `application/pdf` com bytes `%PDF-`.      |
| 422         | `invalid_report`         | Arquivo fora do formato; `issues` lista os campos.          |
| 422         | `rejected`               | O banco recusou os dados (por exemplo, intervalo inválido). |
| 429         | `rate_limited`           | Limite da hora atingido.                                    |
| 503         | `not_configured`         | API desligada neste ambiente.                               |

Nos exemplos, `$FATE_LIGHT_URL` é o endereço do sistema e `$FATE_LIGHT_API_KEY` a chave.

### `GET /api/reports/clients`

Clientes com relatório configurado (sem arquivados): o código para o `client_key`, o modelo e o
dia de ciclo (`null` quando o cliente é por mês civil).

```sh
curl -sS "$FATE_LIGHT_URL/api/reports/clients" \
  -H "Authorization: Bearer $FATE_LIGHT_API_KEY"
```

```json
{
  "clients": [
    {
      "report_key": "cliente-exemplo-b",
      "name": "Cliente Exemplo B",
      "template": "local_service",
      "cycle_start_day": 14,
      "management_started_on": "2026-03-14",
      "active": true
    }
  ]
}
```

### `POST /api/reports/import`

Corpo: o mesmo JSON da importação pela tela. Grava tudo ou nada.

```sh
curl -sS -X POST "$FATE_LIGHT_URL/api/reports/import" \
  -H "Authorization: Bearer $FATE_LIGHT_API_KEY" \
  -H "Content-Type: application/json" \
  --data-binary @relatorio.json
```

Resposta `201`:

```json
{
  "client_id": "4d0c0f3e-8a51-4b8e-9d0f-0c5b6f3b9a11",
  "periods": 1,
  "report_id": "a1f2c3d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  "report_locked": false
}
```

`periods` é quantos períodos de números foram gravados; `report_id` é o relatório do bloco
`report` (ou `null` se o arquivo não trouxe textos); `report_locked: true` avisa que o relatório
já estava enviado e os textos não mudaram.

### `POST /api/reports/{report_id}/document`

O PDF oficial do relatório, como a próxima versão (a anterior continua guardada). `multipart/form-data`
com o arquivo no campo `file`: só `application/pdf`, até 4 MB, conferido pelos bytes iniciais.

```sh
curl -sS -X POST "$FATE_LIGHT_URL/api/reports/$REPORT_ID/document" \
  -H "Authorization: Bearer $FATE_LIGHT_API_KEY" \
  -F "file=@relatorio.pdf;type=application/pdf"
```

Resposta `201`:

```json
{
  "document_id": "0b7d1e9a-3c2f-4e5d-8a6b-7c8d9e0f1a2b",
  "report_id": "a1f2c3d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  "version": 2
}
```

O arquivo fica no armazenamento privado do workspace, com checksum SHA-256. Na tela do relatório
ele aparece para download; a impressão pelo navegador continua como alternativa.
