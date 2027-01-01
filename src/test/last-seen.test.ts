import { isLastSeenStale } from "@/lib/auth/last-seen";

describe("último acesso", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");

  it("grava no primeiro acesso e depois no máximo uma vez por hora", () => {
    expect(isLastSeenStale(null, now)).toBe(true);
    expect(isLastSeenStale("2026-12-06T11:30:00Z", now)).toBe(false);
    expect(isLastSeenStale("2026-12-06T11:00:00Z", now)).toBe(true);
  });
});
