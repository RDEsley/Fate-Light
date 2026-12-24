import { describe, expect, it, vi } from "vitest";

import { readBodyWithLimit } from "@/lib/http/read-body";

function chunkedRequest(chunks: string[], onCancel = vi.fn()) {
  const encoder = new TextEncoder();
  const pending = [...chunks];
  const body = new ReadableStream<Uint8Array>(
    {
      cancel: onCancel,
      pull(controller) {
        const next = pending.shift();
        if (next === undefined) controller.close();
        else controller.enqueue(encoder.encode(next));
      },
    },
    { highWaterMark: 0 },
  );
  const request = { body } as Request;
  return { onCancel, pending, request };
}

describe("readBodyWithLimit", () => {
  it("junta as partes de um corpo dentro do limite", async () => {
    const { request } = chunkedRequest(["olá ", "mundo"]);
    const body = await readBodyWithLimit(request, 20);
    expect(new TextDecoder().decode(body!)).toBe("olá mundo");
  });

  it("para de ler quando o limite passa, mesmo sem content-length", async () => {
    const { onCancel, pending, request } = chunkedRequest(["12345", "67890", "nunca lido"]);
    expect(await readBodyWithLimit(request, 8)).toBeNull();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(pending).toEqual(["nunca lido"]);
  });
});
