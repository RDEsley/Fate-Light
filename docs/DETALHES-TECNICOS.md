# Fate Light — Detalhes técnicos

Conteúdo técnico movido do README principal para mantê-lo enxuto.

## 🏗️ Arquitetura

```mermaid
flowchart LR
    U[Usuário] --> N[Next.js App Router]
    N --> A[Supabase Auth]
    N --> D[(PostgreSQL 17)]
    D --> R[RLS por workspace]
    D --> F[Clientes e serviços]
    D --> C[Cobranças e despesas]
    D --> O[Domínios e alertas]
    U --> I[Importação Excel/CSV]
    I --> V[Prévia e validação]
    V --> D
```

Alguns princípios do projeto:

* Server Components por padrão;
* validação também no servidor;
* isolamento dos dados por `workspace_id`;
* RLS e `FORCE RLS` nas tabelas protegidas;
* FKs compostas para impedir relações entre workspaces;
* valores monetários em `numeric(15,2)`;
* importações confirmadas em uma única transação;
* nenhuma chave privilegiada exposta ao navegador.

---

## 📂 Estrutura

```text
.
├── docs/                     # Requisitos, arquitetura e decisões técnicas
├── scripts/                  # Segurança, tipos do banco e utilitários
├── src/
│   ├── app/                  # Rotas e App Router
│   ├── components/           # Componentes compartilhados
│   ├── config/               # Variáveis e contratos de ambiente
│   ├── features/             # Regras dos domínios funcionais
│   ├── lib/                  # Auth, Supabase e utilitários
│   ├── test/                 # Testes
│   └── types/                # Tipos gerados do PostgreSQL
└── supabase/
    ├── migrations/           # Migrations do banco
    ├── templates/            # Templates locais de autenticação
    └── tests/                # Testes pgTAP
```

---

## 🤖 Assistente com IA

Um agente com tool calling em vários passos, que consulta as cobranças e propõe lembretes. Ele só
escreve depois que a pessoa aprova na tela. Experimente em **Explorar como visitante**, com dados
fictícios: _"Quem está me devendo há mais de 30 dias? Cria um lembrete pra cada um"_.

<!-- GIF da demo: salve em docs/assets/assistente-demo.gif e troque este comentário pela imagem. -->

```mermaid
flowchart LR
    Q[Pergunta] --> L{Limite diário}
    L -- esgotado --> M[Mensagem amigável]
    L -- ok --> G[Modelo Gemini]
    G -. erro de cota .-> F[Fallback Groq]
    G --> R[Tools de leitura]
    F --> R
    R -- dados delimitados --> G
    G --> W[Proposta de escrita]
    W --> C{Cartão de confirmação}
    C -- Cancelar --> A[Resposta]
    C -- Aprovar --> V[Assinatura e revalidação]
    V --> B[(Lembrete salvo)]
    B --> A
```

**Experiência do chat:** histórico de conversas e nova conversa, resposta com carregamento que
acompanha cada etapa, cartão de aprovação com total, copiar e avaliar cada resposta, e painel
expansível. O histórico e as avaliações ficam só no navegador e somem ao sair da conta.

**Decisões técnicas** ([ADR-0026](adr/0026-ai-assistant.md))

- **Leitura restrita:** as tools só chamam consultas fixas sobre a sessão do usuário, com RLS. O
  modelo não recebe documento, telefone, e-mail, endereço nem observações.
- **Aprovação para escrita:** a aprovação é assinada com HMAC no servidor, e a RPC revalida
  workspace, status e atraso. Repetir a aprovação não duplica o lembrete.
- **Injeção de prompt:** retornos de tools são tratados como dados, e a confirmação humana é a
  barreira final.
- **Fallback:** erro de cota na Gemini repete a chamada no Groq, se houver chave.
- **Limite de uso:** 10 mensagens por dia por usuário ou hash de IP, com teto global para visitantes.
- **Dados reais:** ficam desligados por padrão e exigem `AGENT_REAL_DATA_ENABLED=true` e aceite do
  workspace.

**Como rodar localmente**

1. Preencha `GOOGLE_GENERATIVE_AI_API_KEY` e `AGENT_APPROVAL_SECRET` no `.env.local`.
2. Rode `npm run dev`, entre como visitante e abra o ícone de brilho no topo.
3. Opcional: `npm run evals` mede a taxa de acerto contra o modelo real. Gasta cota e não roda no CI.

---

## 🧪 Qualidade e testes

Principais verificações:

```bash
npm run lint
npm run typecheck
npm run test
npm run test:coverage
npm run build
npm run test:e2e
npm run security:check
```

Com o Supabase local:

```bash
npm run db:test
npm run db:types:check
npm run db:lint
npm run db:advisors:security
npm run test:e2e:auth
```

O projeto possui testes de aplicação, banco, acessibilidade e fluxo autenticado.

---

## 🔐 Segurança

O Fate Light foi estruturado para que o isolamento dos dados não dependa apenas da interface.

Entre as principais proteções estão:

* autenticação SSR;
* rotas privadas protegidas;
* RLS por workspace no PostgreSQL;
* validação com Zod e constraints no banco;
* scanner de segredos integrado ao fluxo de qualidade;
* importações processadas em memória;
* nenhuma chave privilegiada utilizada no navegador;
* confirmações reforçadas para operações destrutivas;
* modo visitante sem sessão e sem acesso ao banco: lê apenas dados fictícios em memória.

Para reportar vulnerabilidades, consulte [`SECURITY.md`](../SECURITY.md).

**Não abra issues públicas contendo detalhes exploráveis de segurança.**

---
