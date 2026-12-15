import { vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  update: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/workspace-context", () => ({
  requireWorkspaceContext: vi.fn(async () => ({
    supabase: { from: () => ({ update: mocks.update }) },
    workspaceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    workspaceTimezone: "America/Sao_Paulo",
  })),
}));

import { setReportStatus } from "@/app/relatorios/actions";

const reportId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("setReportStatus", () => {
  beforeEach(() => {
    mocks.update.mockReset();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    });
  });

  it("não marca como enviado com data ausente ou ilegível", async () => {
    for (const sentOn of ["", "31/12/2026"]) {
      const form = new FormData();
      form.set("reportId", reportId);
      form.set("status", "sent");
      form.set("sentOn", sentOn);
      await expect(setReportStatus(form)).rejects.toThrow("status=sent-invalid");
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
