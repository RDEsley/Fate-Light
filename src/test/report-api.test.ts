// Rotas de servidor: FormData e File do Node (undici), não os do jsdom.
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpc = vi.hoisted(() => vi.fn());
const upload = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
const adminClient = vi.hoisted(() => ({ value: true }));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () =>
    adminClient.value ? { rpc, storage: { from: () => ({ remove, upload }) } } : null,
}));

import { POST as attachDocument } from "@/app/api/reports/[reportId]/document/route";
import { GET as listClients } from "@/app/api/reports/clients/route";
import { POST as importReport } from "@/app/api/reports/import/route";
import { apiKeyPrefix, bearerApiKey, generateApiKey, hashApiKey } from "@/features/api-keys/keys";

const pepper = "pepper_value_for_tests_with_32_chars!!";
const { key } = generateApiKey();
const reportId = "11111111-2222-4333-8444-555555555555";
const workspaceId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const clientId = "99999999-8888-4777-8666-555555555555";

function authorized(init: RequestInit = {}) {
  return { ...init, headers: { authorization: `Bearer ${key}`, ...init.headers } };
}

const cycleFile = {
  client_key: "cliente-exemplo-b",
  periods: [{ conversions: 30, kind: "cycle", spend: 900, start: "2026-11-14" }],
  report: { highlight: "Mais contatos.", period: { kind: "cycle", start: "2026-11-14" } },
  schema_version: 2,
  template: "local_service",
};

beforeEach(() => {
  rpc.mockReset();
  upload.mockReset();
  remove.mockReset();
  adminClient.value = true;
  vi.stubEnv("API_KEY_PEPPER", pepper);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("chaves de API", () => {
  it("gera chave com prefixo visível e segredo longo, e reconhece só esse formato", () => {
    const generated = generateApiKey();
    expect(generated.key).toMatch(/^flk_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
    expect(apiKeyPrefix(generated.key)).toBe(generated.prefix);
    expect(generateApiKey().key).not.toBe(generated.key);
    expect(bearerApiKey(`Bearer ${generated.key}`)).toBe(generated.key);
    expect(bearerApiKey(`bearer ${generated.key}  `)).toBe(generated.key);
    expect(bearerApiKey(generated.key)).toBeNull();
    expect(bearerApiKey("Bearer flk_curta_123")).toBeNull();
    expect(bearerApiKey(null)).toBeNull();
  });

  it("o hash depende do pepper e tem o formato que o banco aceita", () => {
    const hash = hashApiKey(key, pepper);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey(key, pepper)).toBe(hash);
    expect(hashApiKey(key, `${pepper}x`)).not.toBe(hash);
  });
});

describe("autenticação das rotas", () => {
  it("responde 503 sem pepper ou sem a chave secreta do servidor", async () => {
    vi.stubEnv("API_KEY_PEPPER", "");
    const withoutPepper = await listClients(
      new Request("https://example.invalid/api/reports/clients", authorized()),
    );
    expect(withoutPepper.status).toBe(503);
    expect(await withoutPepper.json()).toMatchObject({ code: "not_configured" });

    vi.stubEnv("API_KEY_PEPPER", pepper);
    adminClient.value = false;
    const withoutAdmin = await listClients(
      new Request("https://example.invalid/api/reports/clients", authorized()),
    );
    expect(withoutAdmin.status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("recusa sem Bearer válido, sem cache e sem consultar o banco", async () => {
    const response = await listClients(
      new Request("https://example.invalid/api/reports/clients", {
        headers: { authorization: "Bearer qualquer" },
      }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      code: "unauthorized",
      message: expect.any(String),
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("traduz chave revogada e limite do banco sem repassar a mensagem interna", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "FL401", message: "invalid api key" } });
    const revoked = await listClients(
      new Request("https://example.invalid/api/reports/clients", authorized()),
    );
    expect(revoked.status).toBe(401);
    expect(JSON.stringify(await revoked.json())).not.toContain("invalid api key");

    rpc.mockResolvedValueOnce({ data: null, error: { code: "FL429", message: "rate" } });
    const limited = await listClients(
      new Request("https://example.invalid/api/reports/clients", authorized()),
    );
    expect(limited.status).toBe(429);

    rpc.mockResolvedValueOnce({ data: null, error: { code: "42P01", message: "relation x" } });
    const unknown = await listClients(
      new Request("https://example.invalid/api/reports/clients", authorized()),
    );
    expect(unknown.status).toBe(500);
    expect(JSON.stringify(await unknown.json())).not.toContain("relation");
  });
});

describe("GET /api/reports/clients", () => {
  it("lista os clientes do workspace da chave, enviando só o hash", async () => {
    const clients = [
      {
        cycle_start_day: 14,
        name: "Global",
        report_key: "cliente-exemplo-b",
        template: "local_service",
      },
    ];
    rpc.mockResolvedValue({ data: clients, error: null });
    const response = await listClients(
      new Request("https://example.invalid/api/reports/clients", authorized()),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ clients });
    expect(rpc).toHaveBeenCalledWith("api_list_report_clients", {
      p_key_hash: hashApiKey(key, pepper),
    });
  });
});

describe("POST /api/reports/import", () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    importReport(
      new Request(
        "https://example.invalid/api/reports/import",
        authorized({
          body,
          headers: { "content-type": "application/json", ...headers },
          method: "POST",
        }),
      ),
    );

  it("valida o formato 2 e importa o ciclo pelo client_key, sem client_id", async () => {
    rpc.mockResolvedValue({
      data: { client_id: clientId, periods: 1, report_id: reportId, report_locked: false },
      error: null,
    });
    const response = await post(JSON.stringify(cycleFile));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      client_id: clientId,
      periods: 1,
      report_id: reportId,
      report_locked: false,
    });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("api_import_client_report");
    expect(args.p_key_hash).toBe(hashApiKey(key, pepper));
    expect(args.p_payload).toMatchObject({
      client_id: null,
      client_key: "cliente-exemplo-b",
      periods: [
        {
          period_end: "2026-12-13",
          period_kind: "cycle",
          period_start: "2026-11-14",
          spend: "900.00",
        },
      ],
      report: { period_end: "2026-12-13", period_kind: "cycle", period_start: "2026-11-14" },
    });
  });

  it("devolve report_locked quando o relatório já foi enviado", async () => {
    rpc.mockResolvedValue({
      data: { client_id: clientId, periods: 1, report_id: reportId, report_locked: true },
      error: null,
    });
    const response = await post(JSON.stringify(cycleFile));
    expect((await response.json()).report_locked).toBe(true);
  });

  it("recusa JSON inválido, formato errado, tipo de conteúdo e corpo grande", async () => {
    expect((await post("{")).status).toBe(400);

    const invalid = await post(JSON.stringify({ ...cycleFile, schema_version: 1 }));
    expect(invalid.status).toBe(422);
    const body = await invalid.json();
    expect(body.code).toBe("invalid_report");
    expect(body.issues.join(" ")).toContain("formato 2");

    expect((await post(JSON.stringify(cycleFile), { "content-type": "text/plain" })).status).toBe(
      415,
    );
    expect((await post(" ".repeat(256 * 1024 + 1))).status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("corta o corpo enviado em partes, sem content-length, no limite", async () => {
    const chunk = new TextEncoder().encode(" ".repeat(64 * 1024));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 64) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const response = await importReport(
      new Request(
        "https://example.invalid/api/reports/import",
        authorized({
          body: stream,
          // `duplex` é exigido pelo Node para corpo em stream e ainda falta no tipo RequestInit.
          duplex: "half",
          headers: { "content-type": "application/json" },
          method: "POST",
        } as RequestInit),
      ),
    );
    expect(response.status).toBe(413);
    // Parou logo depois de passar de 256 KB, sem ler os 4 MB.
    expect(sent).toBeLessThan(10);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("explica ciclo fora do dia do cliente e cliente de outro workspace", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "FL409" } });
    const mismatch = await post(JSON.stringify(cycleFile));
    expect(mismatch.status).toBe(409);
    expect((await mismatch.json()).code).toBe("cycle_mismatch");

    rpc.mockResolvedValueOnce({ data: null, error: { code: "FL404" } });
    expect((await post(JSON.stringify(cycleFile))).status).toBe(404);
  });
});

describe("POST /api/reports/{report_id}/document", () => {
  const pdfBytes = new TextEncoder().encode("%PDF-1.7\n%conteúdo de teste\n");
  const send = (file: File | null, id = reportId) => {
    const form = new FormData();
    if (file) form.set("file", file);
    return attachDocument(
      new Request(
        `https://example.invalid/api/reports/${id}/document`,
        authorized({ body: form, method: "POST" }),
      ),
      { params: Promise.resolve({ reportId: id }) },
    );
  };

  it("guarda o PDF na pasta do workspace da chave e registra a versão com checksum", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "api_report_document_target"
        ? { data: { client_id: clientId, next_version: 2, workspace_id: workspaceId }, error: null }
        : { data: { document_id: clientId, version: 2 }, error: null },
    );
    upload.mockResolvedValue({ error: null });
    const response = await send(new File([pdfBytes], "relatorio.pdf", { type: "application/pdf" }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      document_id: clientId,
      report_id: reportId,
      version: 2,
    });
    const [path, , options] = upload.mock.calls[0];
    expect(path).toMatch(
      new RegExp(`^${workspaceId}/reports/${reportId}/[0-9a-f-]{36}/relatorio-v2\\.pdf$`),
    );
    expect(options).toMatchObject({ contentType: "application/pdf", upsert: false });
    const attach = rpc.mock.calls.find(([name]) => name === "api_attach_report_document");
    expect(attach?.[1]).toMatchObject({
      p_object_path: path,
      p_report_id: reportId,
      p_size_bytes: pdfBytes.length,
    });
    expect(attach?.[1].p_checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("aceita só PDF de verdade e até 4 MB", async () => {
    // A chave é conferida antes de ler o corpo; arquivo recusado não chega ao Storage.
    rpc.mockResolvedValue({
      data: { client_id: clientId, next_version: 1, workspace_id: workspaceId },
      error: null,
    });
    const fake = await send(new File(["<html>"], "relatorio.pdf", { type: "application/pdf" }));
    expect(fake.status).toBe(415);
    const image = await send(new File([pdfBytes], "relatorio.png", { type: "image/png" }));
    expect(image.status).toBe(415);
    const missing = await send(null);
    expect(missing.status).toBe(400);
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set(pdfBytes);
    const large = await send(new File([big], "relatorio.pdf", { type: "application/pdf" }));
    expect(large.status).toBe(413);
    expect(upload).not.toHaveBeenCalled();
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain("api_attach_report_document");
  });

  it("relatório de outro workspace dá 404 e nada é enviado ao Storage", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "FL404" } });
    const response = await send(new File([pdfBytes], "relatorio.pdf", { type: "application/pdf" }));
    expect(response.status).toBe(404);
    expect(upload).not.toHaveBeenCalled();
    expect(
      (await send(new File([pdfBytes], "r.pdf", { type: "application/pdf" }), "x")).status,
    ).toBe(404);
  });

  it("apaga o arquivo enviado se o registro falhar", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "api_report_document_target"
        ? { data: { client_id: clientId, next_version: 1, workspace_id: workspaceId }, error: null }
        : { data: null, error: { code: "FL422" } },
    );
    upload.mockResolvedValue({ error: null });
    const response = await send(new File([pdfBytes], "relatorio.pdf", { type: "application/pdf" }));
    expect(response.status).toBe(422);
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  });
});
