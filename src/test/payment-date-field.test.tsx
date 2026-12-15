import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { PaymentDateField } from "@/app/cobrancas/payment-date-field";
import { WorkspaceTimeZoneProvider } from "@/components/ui/workspace-time-zone";

describe("PaymentDateField", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sugere o hoje do fuso da empresa, não o do navegador", () => {
    // 15/12 às 23h em Honolulu já é 16/12 em Kiritimati (UTC+14).
    vi.useFakeTimers({ now: new Date("2026-12-16T09:00:00.000Z"), toFake: ["Date"] });

    const { unmount } = render(
      <WorkspaceTimeZoneProvider timeZone="Pacific/Honolulu">
        <PaymentDateField />
      </WorkspaceTimeZoneProvider>,
    );
    expect(screen.getByLabelText(/Data do pagamento/)).toHaveValue("15/12/2026");
    unmount();

    render(
      <WorkspaceTimeZoneProvider timeZone="Pacific/Kiritimati">
        <PaymentDateField />
      </WorkspaceTimeZoneProvider>,
    );
    expect(screen.getByLabelText(/Data do pagamento/)).toHaveValue("16/12/2026");
  });
});
