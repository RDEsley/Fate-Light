import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(rootDirectory, "src"),
    },
  },
  test: {
    // Formulários digitados campo a campo passam de 5s com a máquina carregada.
    testTimeout: 15_000,
    environment: "jsdom",
    exclude: ["src/test/e2e/**", "node_modules/**", ".next/**"],
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      // As Server Actions e rotas que mexem em dinheiro, senha e lembretes entram na conta:
      // antes a porcentagem não dizia nada sobre elas.
      include: [
        "src/app/_actions/**/*.ts",
        "src/app/alertas/actions.ts",
        "src/app/api/cron/**/route.ts",
        "src/app/api/webhooks/**/route.ts",
        "src/app/auth/**/route.ts",
        "src/app/page.tsx",
        "src/lib/auth/recovery-proof.ts",
        "src/lib/documents/**/*.ts",
        "src/components/**/*.tsx",
        "src/config/env/**/*.ts",
        "src/features/**/*.ts",
        "src/lib/auth/redirects.ts",
        "src/lib/forms/**/*.ts",
        "src/lib/profile/**/*.ts",
        "src/lib/supabase/**/*.ts",
      ],
      thresholds: {
        branches: 75,
        functions: 80,
        lines: 80,
        statements: 80,
      },
    },
  },
});
