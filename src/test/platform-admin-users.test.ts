import {
  adminPasswordSchema,
  adminProfileSchema,
  canDeleteImmediately,
  countPlatformUsers,
  filterPlatformUsers,
  parsePlatformUserFilter,
  readPurgedFiles,
  platformUserState,
  type PlatformUser,
} from "@/features/platform-admin/users";

function user(overrides: Partial<PlatformUser>): PlatformUser {
  return {
    account_status: "active",
    banned_until: null,
    clients_count: 0,
    created_at: "2026-12-01T12:00:00.000Z",
    email: "ana@example.test",
    email_confirmed_at: null,
    full_name: "Ana Exemplo",
    is_platform_admin: false,
    last_seen_at: null,
    last_sign_in_at: null,
    phone: null,
    user_id: "11111111-1111-4111-8111-111111111111",
    workspace_name: "Ana Marketing",
    workspace_status: "active",
    ...overrides,
  };
}

describe("administração da plataforma", () => {
  it("traduz o status da conta para a situação exibida", () => {
    expect(platformUserState({ account_status: "active" })).toBe("active");
    expect(platformUserState({ account_status: "suspended" })).toBe("blocked");
    expect(platformUserState({ account_status: "deletion_pending" })).toBe("deletion");
    expect(platformUserState({ account_status: "onboarding" })).toBe("onboarding");
    expect(platformUserState({ account_status: null })).toBe("onboarding");
  });

  it("filtra por situação e busca sem acento em nome, e-mail e empresa", () => {
    const users = [
      user({}),
      user({
        account_status: "suspended",
        email: "joao@example.test",
        full_name: "João",
        user_id: "2",
        workspace_name: "Padaria",
      }),
    ];
    expect(filterPlatformUsers(users, "blocked", "")).toHaveLength(1);
    expect(filterPlatformUsers(users, "all", "joao")[0]?.full_name).toBe("João");
    expect(filterPlatformUsers(users, "all", "padaria")).toHaveLength(1);
    expect(filterPlatformUsers(users, "active", "joao")).toHaveLength(0);
    expect(parsePlatformUserFilter("nope")).toBe("all");
  });

  it("conta por situação e as contas novas dos últimos 30 dias", () => {
    const counts = countPlatformUsers(
      [
        user({}),
        user({ account_status: "suspended", created_at: "2026-01-01T00:00:00.000Z" }),
        user({ account_status: null }),
      ],
      new Date("2026-12-15T12:00:00.000Z"),
    );
    expect(counts).toEqual({
      active: 1,
      blocked: 1,
      deletion: 0,
      newLast30Days: 2,
      onboarding: 1,
      total: 3,
    });
  });

  it("só apaga na hora conta sem empresa", () => {
    expect(canDeleteImmediately({ workspace_name: null })).toBe(true);
    expect(canDeleteImmediately({ workspace_name: "Ana Marketing" })).toBe(false);
  });

  it("valida perfil e senha", () => {
    expect(
      adminProfileSchema.safeParse({ email: " Ana@Example.test ", fullName: "Ana", phone: "" }).data
        ?.email,
    ).toBe("ana@example.test");
    expect(
      adminProfileSchema.safeParse({ email: "ana@example.test", fullName: "A", phone: "" }).success,
    ).toBe(false);
    expect(
      adminProfileSchema.safeParse({ email: "ana@example.test", fullName: "Ana", phone: "123" })
        .success,
    ).toBe(false);
    expect(adminPasswordSchema.safeParse("1234567").success).toBe(false);
    expect(adminPasswordSchema.safeParse("12345678").success).toBe(true);
  });

  it("agrupa por bucket os arquivos que a exclusão definitiva precisa apagar", () => {
    const files = readPurgedFiles({
      files: [
        { bucket: "workspace-documents", name: "w1/a.pdf" },
        { bucket: "workspace-documents", name: "w1/b.pdf" },
        { bucket: "profile-avatars", name: "u1/foto.png" },
        { bucket: 1, name: "x" },
      ],
      workspaces: 1,
    });
    expect([...files.entries()]).toEqual([
      ["workspace-documents", ["w1/a.pdf", "w1/b.pdf"]],
      ["profile-avatars", ["u1/foto.png"]],
    ]);
    expect(readPurgedFiles(null).size).toBe(0);
  });
});