import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import {
  createRecoveryProof,
  recoveryProofCookie,
  recoveryProofCookieOptions,
} from "@/lib/auth/recovery-proof";
import { appendNextPath, sanitizeNextPath } from "@/lib/auth/redirects";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const acceptedTypes = ["email", "magiclink", "recovery"] as const satisfies EmailOtpType[];

/**
 * Tipo do link vindo da URL, reduzido aos aceitos. Ele só escolhe qual verificação pedir: quem
 * decide se o link vale é o Supabase, que recusa um token usado com o tipo errado.
 */
function otpTypeOf(value: string | null) {
  return acceptedTypes.find((accepted) => accepted === value) ?? null;
}
const recoveryPath = "/redefinir-senha";

type SessionResult = {
  data?: { session?: { user?: { id?: string } | null } | null; user?: { id?: string } | null };
};

/**
 * Link de recuperação aberto neste navegador: o redirecionamento leva a prova que libera a
 * troca de senha sem a senha atual (ver recovery-proof.ts).
 */
function continueTo(request: NextRequest, nextPath: string, recoveryUserId: string | null) {
  const response = NextResponse.redirect(
    new URL(appendNextPath("/auth/continue", nextPath), request.url),
  );
  const proof = recoveryUserId ? createRecoveryProof(recoveryUserId) : null;
  if (proof) {
    response.cookies.set(
      recoveryProofCookie,
      proof,
      recoveryProofCookieOptions(request.nextUrl.protocol === "https:"),
    );
  }
  return response;
}

function sessionUserId(result: SessionResult) {
  return result.data?.user?.id ?? result.data?.session?.user?.id ?? null;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = otpTypeOf(request.nextUrl.searchParams.get("type"));
  const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
  const supabase = await createServerSupabaseClient();

  const verified =
    tokenHash && type ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type }) : null;
  if (verified && !verified.error) {
    // A prova de recuperação só sai de um token que o Supabase aceitou como de recuperação.
    return continueTo(request, nextPath, type === "recovery" ? sessionUserId(verified) : null);
  }

  if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code);

    // O link do template padrão não diz o tipo; só o pedido de recuperação aponta para cá.
    if (!result.error) {
      return continueTo(
        request,
        nextPath,
        nextPath === recoveryPath ? sessionUserId(result) : null,
      );
    }
  }

  return NextResponse.redirect(new URL("/auth/error", request.url));
}
