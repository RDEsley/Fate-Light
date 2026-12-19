import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/configuracoes/api/actions", () => ({ revokeApiKey: vi.fn() }));

import { ApiKeyList, type ApiKeyItem } from "@/app/configuracoes/api/api-key-list";

const key = (id: string, values: Partial<ApiKeyItem> = {}): ApiKeyItem => ({
  created_at: "2026-12-01T12:00:00Z",
  id,
  last_used_at: null,
  name: `Chave ${id}`,
  prefix: `flk_exemplo${id}`,
  revoked_at: null,
  ...values,
});

describe("lista de chaves de API", () => {
  it("deixa as ativas à vista e recolhe as revogadas, sem botão de revogar", () => {
    render(
      <ApiKeyList
        keys={[key("1"), key("2", { revoked_at: "2026-12-10T12:00:00Z" })]}
        timeZone="America/Sao_Paulo"
      />,
    );
    expect(screen.getByText("Chave 1")).toBeVisible();
    expect(screen.getByText(/Nunca usada/)).toBeVisible();
    expect(screen.getByText("1 chave revogada").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "Revogar a chave Chave 1" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Revogar a chave Chave 2" })).toBeNull();
  });

  it("diz quando só restam chaves revogadas", () => {
    render(
      <ApiKeyList
        keys={[key("1", { revoked_at: "2026-12-10T12:00:00Z" })]}
        timeZone="America/Sao_Paulo"
      />,
    );
    expect(screen.getByText("Nenhuma chave ativa.")).toBeVisible();
  });
});
