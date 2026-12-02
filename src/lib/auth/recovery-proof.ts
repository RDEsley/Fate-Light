import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { getServerEnvironment } from "@/config/env/server";

/**
 * Prova curta de que a sessão atual veio de um link de recuperação de senha. Sem ela, qualquer
 * sessão aberta — inclusive uma esquecida em outro computador — podia trocar a senha sem
 * conhecer a atual e tomar a conta.
 *
 * O cookie é httpOnly, vale 15 minutos, fica preso ao usuário e é assinado com uma chave
 * derivada da chave secreta do servidor. Sem a chave configurada, nenhuma prova é emitida e a
 * redefinição falha fechada.
 */
export const recoveryProofCookie = "fl_password_recovery";
export const recoveryProofMaxAgeSeconds = 15 * 60;

function signingKey() {
  const secret = getServerEnvironment().SUPABASE_SECRET_KEY;
  return secret
    ? createHmac("sha256", secret).update("fate-light:password-recovery").digest()
    : null;
}

function sign(key: Buffer, payload: string) {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function createRecoveryProof(userId: string, now = Date.now()) {
  const key = signingKey();
  if (!key || !userId) return null;
  const payload = `${userId}.${now + recoveryProofMaxAgeSeconds * 1000}`;
  return `${payload}.${sign(key, payload)}`;
}

export function isValidRecoveryProof(value: string | undefined, userId: string, now = Date.now()) {
  const key = signingKey();
  if (!key || !value) return false;
  const [subject, expires, provided, ...rest] = value.split(".");
  if (rest.length || !subject || !expires || !provided || subject !== userId) return false;
  const expiresAt = Number(expires);
  if (!Number.isSafeInteger(expiresAt) || expiresAt < now) return false;
  const expected = Buffer.from(sign(key, `${subject}.${expires}`), "utf8");
  const received = Buffer.from(provided, "utf8");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/**
 * A própria sessão também diz como foi aberta (`amr`). Link de recuperação, código ou link
 * mágico provam acesso ao e-mail, o mesmo que a recuperação exige; o Auth rotula esse login de
 * formas diferentes conforme o fluxo. Vale como prova quando o cookie não existe (por exemplo,
 * ambiente sem a chave secreta), desde que recente. Login por senha nunca vale.
 */
const emailProofMethods = new Set(["recovery", "otp", "magiclink"]);

export function hasRecentRecoveryLogin(amr: unknown, now = Date.now()) {
  if (!Array.isArray(amr)) return false;
  return amr.some((entry: unknown) => {
    if (!entry || typeof entry !== "object") return false;
    const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown };
    return (
      typeof method === "string" &&
      emailProofMethods.has(method) &&
      typeof timestamp === "number" &&
      now - timestamp * 1000 <= recoveryProofMaxAgeSeconds * 1000
    );
  });
}

export function recoveryProofCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    maxAge: recoveryProofMaxAgeSeconds,
    path: "/",
    sameSite: "lax" as const,
    secure,
  };
}
