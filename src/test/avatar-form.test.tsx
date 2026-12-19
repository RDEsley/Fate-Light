import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { uploadAvatar } = vi.hoisted(() => ({
  uploadAvatar: vi.fn(async (state: unknown) => state),
}));
vi.mock("@/app/perfil/avatar-actions", () => ({
  removeAvatar: vi.fn(async (state: unknown) => state),
  uploadAvatar,
}));

import { AvatarForm } from "@/app/perfil/avatar-form";
import { maxAvatarBytes } from "@/features/profile/avatar";

function choose(size: number) {
  const file = new File(["x"], "foto.png", { type: "image/png" });
  Object.defineProperty(file, "size", { value: size });
  fireEvent.change(screen.getByLabelText("Foto de perfil"), { target: { files: [file] } });
}

describe("foto de perfil", () => {
  beforeEach(() => uploadAvatar.mockClear());

  it("o botão pede o arquivo, e escolher já envia", async () => {
    render(<AvatarForm hasAvatar={false} />);
    const open = vi.spyOn(screen.getByLabelText("Foto de perfil"), "click");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar foto" }));
    expect(open).toHaveBeenCalledOnce();
    expect(uploadAvatar).not.toHaveBeenCalled();

    choose(100);
    await vi.waitFor(() => expect(uploadAvatar).toHaveBeenCalledOnce());
  });

  it("recusa foto grande sem enviar", () => {
    render(<AvatarForm hasAvatar />);
    choose(maxAvatarBytes + 1);
    expect(screen.getByText("A foto precisa ter até 2 MB.")).toBeVisible();
    expect(uploadAvatar).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remover" })).toBeVisible();
  });
});
