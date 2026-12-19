import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Mascot } from "@/components/ui/mascot";

describe("Mascot", () => {
  it("só solta Z quando dorme, e nos outros humores ganha boca", () => {
    const { container, rerender } = render(<Mascot mood="sleepy" />);
    expect(container.textContent).toBe("ZzZ");
    expect(container.querySelector("b")).toBeNull();

    for (const mood of ["happy", "watchful", "winking"] as const) {
      rerender(<Mascot mood={mood} />);
      expect(container.textContent).toBe("");
      expect(container.querySelector("b")).not.toBeNull();
      expect(container.firstElementChild).toHaveAttribute("data-mood", mood);
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    }
  });
});
