import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import {
  createRecoveryProof,
  recoveryProofCookie,
  recoveryProofCookieOptions,
} from "@/lib/auth/recovery-proof";
import { appendNextPath, sanitizeNextPath } from "@/lib/auth/redirects";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const acceptedTypes = new Set<EmailOtpType>(["email", "magiclink", "recovery"]);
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
  const type = request.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
  const supabase = await createServerSupabaseClient();

  if (tokenHash && type && acceptedTypes.has(type)) {
    const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });

    if (!result.error) {
      return continueTo(request, nextPath, type === "recovery" ? sessionUserId(result) : null);
    }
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
