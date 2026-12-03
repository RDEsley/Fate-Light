# Política de segurança

## Versões suportadas

Enquanto o Fate Light estiver na linha `0.x`, a manutenção de segurança se concentra na versão
atual publicada. O suporte a uma versão 1.0 será definido no respectivo release.

| Versão     | Suporte                  |
| ---------- | ------------------------ |
| `0.29.0`   | Atual publicada          |
| Anteriores | Sem manutenção planejada |

## Relatar uma vulnerabilidade

Não abra issue pública, pull request ou discussão com detalhes que possam permitir exploração.
Use o relato privado do GitHub (aba **Security** → **Report a vulnerability**) e informe, de forma
objetiva:

- descrição e impacto potencial;
- passos mínimos de reprodução, sem dados reais;
- versão, ambiente e evidências seguras;
- possíveis medidas de contenção, se conhecidas.

## Tratamento

O recebimento não implica prazo ou recompensa. O responsável avaliará impacto, reprodução e
correção; atualizações de segurança serão publicadas quando isso for seguro. Evite divulgar a
vulnerabilidade antes de uma correção ou orientação de mitigação.

## Práticas do projeto

- dependências, segredo e configuração passam por gates de CI;
- dados financeiros são isolados por workspace com RLS;
- documentos fiscais usam armazenamento privado e URLs temporárias;
- segredos e dados reais não devem entrar no repositório, testes ou logs;
- empresas/marcas (`client_entities`) usam FK composta com o cliente e policies de workspace;
  consolidação exige frase `CONSOLIDAR` e recusa quando os totais financeiros não batem;
- o modo visitante não cria sessão nem consulta o banco: as telas leem dados fictícios em memória,
  toda escrita é recusada e Server Actions não rodam para quem não tem conta (ADR-0021);
- funções privilegiadas buscam o registro já filtrado pelo workspace de quem chama: id de outro
  workspace responde como inexistente e nenhuma linha alheia é travada;
- o CSP libera scripts só pelo nonce gerado a cada pedido (`'strict-dynamic'`, sem
  `'unsafe-inline'` em `script-src`);
- planilhas `.xlsx` são descompactadas com teto de 64 MB antes da leitura, contra zip bomb;
- o GitHub tem secret scanning com push protection, Dependabot, CodeQL (suíte estendida) e
  aprovação obrigatória de workflows de colaboradores externos.

## Riscos residuais conhecidos

- Confirmação de e-mail, SMTP e Turnstile de produção ainda dependem de configuração manual antes
  do release 1.0.
- O envio de e-mail de produção depende da configuração de SMTP enquanto o projeto não possui
  domínio próprio; autenticação por senha permanece disponível.
- `braces` <= 3.0.3 (GHSA-vfj7-8cjw-p6xm, negação de serviço) não tem versão corrigida. Chega
  somente por `@next/eslint-plugin-next`, usado no lint, e não entra no app em produção. A
  exceção fica registrada em `scripts/audit-dependencies.mjs`, que continua barrando qualquer
  outro aviso alto ou crítico; remova-a quando houver correção publicada.
- Proteção contra senhas vazadas (Leaked Password Protection) no Auth do Supabase, se ainda
  desativada no projeto remoto, permanece pendência operacional de produção.
- Funções `security definer` que o usuário autenticado chama ficam no schema `public`, ao contrário
  do padrão `private` + wrapper do ADR-0008. Todas conferem o dono e são cobertas por pgTAP de
  isolamento; mover para `private` é uma refatoração futura.
- O limite diário global do assistente no modo visitante pode ser esgotado por quem troca de IP,
  deixando só a demonstração do assistente indisponível até o dia seguinte. O custo segue limitado.
- `style-src` mantém `'unsafe-inline'`, porque atributos `style` renderizados no servidor não aceitam
  nonce; estilo não executa script.
