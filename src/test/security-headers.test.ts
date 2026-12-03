import { NextRequest, NextResponse } from "next/server";

import { applySecurityHeaders, createNonce, proxy } from "@/proxy";

it("aplica o hardening HTTP sem bloquear Supabase ou Turnstile", () => {
  const response = applySecurityHeaders(NextResponse.next(), "bm9uY2U=");
  const policy = response.headers.get("content-security-policy");

  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("https://example.supabase.co");
  expect(policy).toContain("https://challenges.cloudflare.com");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
});

it("só libera scripts com o nonce do pedido, sem 'unsafe-inline'", () => {
  const policy =
    applySecurityHeaders(NextResponse.next(), "bm9uY2U=").headers.get("content-security-policy") ??
    "";
  const scriptSource = policy.split("; ").find((directive) => directive.startsWith("script-src"));

  expect(scriptSource).toContain("'nonce-bm9uY2U='");
  expect(scriptSource).toContain("'strict-dynamic'");
  expect(scriptSource).not.toContain("'unsafe-inline'");
});

it("gera um nonce imprevisível a cada pedido", () => {
  const nonces = new Set(Array.from({ length: 50 }, createNonce));

  expect(nonces.size).toBe(50);
  for (const nonce of nonces) expect(Buffer.from(nonce, "base64").length).toBeGreaterThan(15);
});

it("entrega ao Next.js e ao navegador o mesmo nonce", async () => {
  const request = new NextRequest("https://app.example/");
  const response = await proxy(request);
  const nonce = request.headers.get("x-nonce");

  expect(nonce).toBeTruthy();
  expect(request.headers.get("content-security-policy")).toContain(`'nonce-${nonce}'`);
  expect(response.headers.get("content-security-policy")).toContain(`'nonce-${nonce}'`);
});
