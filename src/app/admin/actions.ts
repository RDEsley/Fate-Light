"use server";

import { revalidatePath } from "next/cache";

import { publicEnvironment } from "@/config/env/public";
import { requirePlatformAdmin } from "@/features/platform-admin/guard";
import {
  adminPasswordSchema,
  adminProfileSchema,
  adminReasonSchema,
  adminUserIdSchema,
  readPurgedFiles,
} from "@/features/platform-admin/users";
import { rejectSubmission, type ActionState } from "@/lib/forms/action-state";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type AdminActionState = ActionState & {
  /** Link de redefinição gerado agora; aparece uma vez para o administrador copiar. */
  recoveryLink?: string;
};

const pagePath = "/admin";
/** Bloqueio no Auth até ser liberado: "100 anos" é o jeito do Supabase de dizer "indefinido". */
const indefiniteBan = "876000h";
const unavailable = "A administração de contas não está configurada neste ambiente.";
const failed = "Não foi possível concluir agora. Tente de novo em instantes.";

function readReason(formData: FormData) {
  return adminReasonSchema.safeParse(String(formData.get("reason") ?? ""));
}

function readUserId(formData: FormData) {
  return adminUserIdSchema.safeParse(formData.get("userId"));
}

function reasonError(formData: FormData, message: string) {
  return rejectSubmission(formData, message, { reason: message });
}

/** Mensagens do banco que a tela traduz; o resto vira um aviso genérico, sem detalhe interno. */
function databaseMessage(message: string | undefined) {
  if (message?.includes("cannot change own status"))
    return "Você não pode bloquear a própria conta.";
  if (message?.includes("cannot delete own account"))
    return "Você não pode excluir a própria conta.";
  if (message?.includes("platform admin required"))
    return "Apenas administradores podem fazer isso.";
  return failed;
}

/** Nome, telefone e e-mail. O e-mail mora no Auth e muda pela chave secreta, com evento próprio. */
export async function updatePlatformUser(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const userId = readUserId(formData);
  const reason = readReason(formData);
  // Conta sem perfil (cadastro não concluído) só tem o e-mail de acesso para editar: o nome
  // fica com um marcador só para passar no schema e não vai ao banco (ver `if (hasProfile)`).
  const hasProfile = formData.get("hasProfile") !== "0";
  const raw = {
    email: formData.get("email") ?? "",
    fullName: hasProfile ? (formData.get("fullName") ?? "") : "--",
    phone: hasProfile ? (formData.get("phone") ?? "") : "",
  };
  const profile = adminProfileSchema.safeParse(raw);
  if (!userId.success) return rejectSubmission(formData, "Conta não identificada.");
  if (!profile.success) {
    const issue = profile.error.issues[0];
    const field = String(issue?.path[0] ?? "fullName");
    return rejectSubmission(formData, issue?.message ?? "Revise os dados.", {
      [field]: issue?.message ?? "Revise este campo.",
    });
  }
  if (!reason.success) return reasonError(formData, reason.error.issues[0]?.message ?? "");

  const context = await requirePlatformAdmin();
  const admin = createAdminSupabaseClient();
  if (!admin) return rejectSubmission(formData, unavailable);

  const { data: current, error: currentError } = await admin.auth.admin.getUserById(userId.data);
  if (currentError || !current.user) return rejectSubmission(formData, "Conta não encontrada.");

  if (hasProfile) {
    const { error: profileError } = await context.supabase.rpc("admin_update_profile", {
      p_full_name: profile.data.fullName,
      p_phone: profile.data.phone,
      p_reason: reason.data,
      p_user_id: userId.data,
    });
    if (profileError) return rejectSubmission(formData, databaseMessage(profileError.message));
  }

  if (profile.data.email !== (current.user.email ?? "").toLowerCase()) {
    const { error: eventError } = await context.supabase.rpc("admin_record_event", {
      p_action: "email_changed",
      p_reason: reason.data,
      p_target_user_id: userId.data,
    });
    if (eventError) return rejectSubmission(formData, databaseMessage(eventError.message));
    const { error } = await admin.auth.admin.updateUserById(userId.data, {
      email: profile.data.email,
      email_confirm: true,
    });
    if (error) {
      const message = /already|registered|exists/i.test(error.message)
        ? "Este e-mail já pertence a outra conta."
        : failed;
      return rejectSubmission(formData, message, { email: message });
    }
  }

  revalidatePath(pagePath);
  return { message: "Conta atualizada.", status: "success" };
}

/** Bloquear e liberar. O perfil decide o acesso; o bloqueio no Auth derruba as sessões abertas. */
export async function setPlatformUserStatus(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const userId = readUserId(formData);
  const reason = readReason(formData);
  const status = formData.get("status");
  if (!userId.success || (status !== "active" && status !== "suspended")) {
    return rejectSubmission(formData, "Conta não identificada.");
  }
  if (!reason.success) return reasonError(formData, reason.error.issues[0]?.message ?? "");

  const context = await requirePlatformAdmin();
  const { data, error } = await context.supabase.rpc("admin_set_account_status", {
    p_reason: reason.data,
    p_status: status,
    p_user_id: userId.data,
  });
  if (error) return rejectSubmission(formData, databaseMessage(error.message));
  if (data === "not_found") {
    return rejectSubmission(
      formData,
      "A conta ainda não concluiu o cadastro: não há o que bloquear.",
    );
  }

  // O perfil já mudou; o ban no Auth derruba também a sessão. Se falhar, avisa em vez de fingir.
  const admin = createAdminSupabaseClient();
  const { error: banError } = admin
    ? await admin.auth.admin.updateUserById(userId.data, {
        ban_duration: status === "suspended" ? indefiniteBan : "none",
      })
    : { error: new Error("admin client unavailable") };

  revalidatePath(pagePath);
  if (banError) {
    return {
      message:
        status === "suspended"
          ? "Conta bloqueada no sistema, mas o login não foi barrado. Tente de novo."
          : "Conta liberada no sistema, mas o login segue barrado. Tente de novo.",
      status: "error",
    };
  }
  return {
    message: status === "suspended" ? "Conta bloqueada." : "Conta liberada.",
    status: "success",
  };
}

/**
 * Link de redefinição para o administrador repassar (WhatsApp, por exemplo). Não depende do
 * limite de e-mails do Supabase. Quem abre o link entra como a conta: por isso ele aparece uma
 * vez e a tela avisa para não abrir no próprio navegador.
 */
export async function createPlatformRecoveryLink(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const userId = readUserId(formData);
  const reason = readReason(formData);
  if (!userId.success) return rejectSubmission(formData, "Conta não identificada.");
  if (!reason.success) return reasonError(formData, reason.error.issues[0]?.message ?? "");

  const context = await requirePlatformAdmin();
  const admin = createAdminSupabaseClient();
  if (!admin) return rejectSubmission(formData, unavailable);
  const { data: target } = await admin.auth.admin.getUserById(userId.data);
  if (!target.user?.email) return rejectSubmission(formData, "A conta não tem e-mail.");

  const { error: eventError } = await context.supabase.rpc("admin_record_event", {
    p_action: "password_reset_sent",
    p_reason: reason.data,
    p_target_user_id: userId.data,
  });
  if (eventError) return rejectSubmission(formData, databaseMessage(eventError.message));

  const { data, error } = await admin.auth.admin.generateLink({
    email: target.user.email,
    type: "recovery",
  });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return rejectSubmission(formData, failed);

  const link = new URL("/auth/confirm", publicEnvironment.NEXT_PUBLIC_APP_URL);
  link.searchParams.set("token_hash", tokenHash);
  link.searchParams.set("type", "recovery");
  link.searchParams.set("next", "/redefinir-senha");
  return {
    message: "Link gerado. Copie e envie para a pessoa.",
    recoveryLink: link.toString(),
    status: "success",
  };
}

/** Senha provisória definida pelo administrador; a pessoa troca depois em Perfil. */
export async function setPlatformUserPassword(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const userId = readUserId(formData);
  const reason = readReason(formData);
  const password = adminPasswordSchema.safeParse(String(formData.get("password") ?? ""));
  if (!userId.success) return rejectSubmission(formData, "Conta não identificada.");
  if (!password.success) {
    const message = password.error.issues[0]?.message ?? "Senha inválida.";
    return actionWithoutPassword(formData, message, { password: message });
  }
  if (formData.get("confirmPassword") !== password.data) {
    const message = "As senhas não são iguais.";
    return actionWithoutPassword(formData, message, { confirmPassword: message });
  }
  if (!reason.success) {
    return actionWithoutPassword(formData, reason.error.issues[0]?.message ?? "", {
      reason: reason.error.issues[0]?.message ?? "",
    });
  }

  const context = await requirePlatformAdmin();
  const admin = createAdminSupabaseClient();
  if (!admin) return actionWithoutPassword(formData, unavailable);

  const { error: eventError } = await context.supabase.rpc("admin_record_event", {
    p_action: "password_set",
    p_reason: reason.data,
    p_target_user_id: userId.data,
  });
  if (eventError) return actionWithoutPassword(formData, databaseMessage(eventError.message));

  const { error } = await admin.auth.admin.updateUserById(userId.data, {
    password: password.data,
  });
  if (error) {
    const message = /weak|password/i.test(error.message)
      ? "O Supabase recusou a senha. Use uma senha mais forte."
      : failed;
    return actionWithoutPassword(formData, message, { password: message });
  }
  return {
    message: "Senha alterada. Envie a senha provisória por um canal seguro.",
    status: "success",
  };
}

/** Conta nova com e-mail já confirmado; o nome e a empresa vêm no primeiro acesso (onboarding). */
export async function createPlatformUser(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const email = adminProfileSchema.shape.email.safeParse(formData.get("email") ?? "");
  const password = adminPasswordSchema.safeParse(String(formData.get("password") ?? ""));
  const reason = readReason(formData);
  if (!email.success) {
    const message = email.error.issues[0]?.message ?? "Informe um e-mail válido.";
    return actionWithoutPassword(formData, message, { email: message });
  }
  if (!password.success) {
    const message = password.error.issues[0]?.message ?? "Senha inválida.";
    return actionWithoutPassword(formData, message, { password: message });
  }
  if (!reason.success) {
    const message = reason.error.issues[0]?.message ?? "";
    return actionWithoutPassword(formData, message, { reason: message });
  }

  const context = await requirePlatformAdmin();
  const admin = createAdminSupabaseClient();
  if (!admin) return actionWithoutPassword(formData, unavailable);

  const { data: created, error } = await admin.auth.admin.createUser({
    email: email.data,
    email_confirm: true,
    password: password.data,
  });
  if (error || !created.user) {
    const message = /already|registered|exists/i.test(error?.message ?? "")
      ? "Já existe uma conta com este e-mail."
      : failed;
    return actionWithoutPassword(formData, message, { email: message });
  }
  // O evento precisa do id que só existe depois de criar. Sem evento, a conta não fica.
  const { error: eventError } = await context.supabase.rpc("admin_record_event", {
    p_action: "user_created",
    p_reason: reason.data,
    p_target_user_id: created.user.id,
  });
  if (eventError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return actionWithoutPassword(formData, databaseMessage(eventError.message));
  }
  revalidatePath(pagePath);
  return {
    message: "Conta criada. No primeiro acesso a pessoa informa o nome e a empresa.",
    status: "success",
  };
}

/**
 * Excluir na hora: empresa, registros, arquivos e login. Exceção à retenção decidida pelo
 * administrador (ADR-0041); fica só o evento de auditoria.
 */
export async function deletePlatformUser(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const userId = readUserId(formData);
  const reason = readReason(formData);
  if (!userId.success) return rejectSubmission(formData, "Conta não identificada.");
  if (!reason.success) return reasonError(formData, reason.error.issues[0]?.message ?? "");
  if (String(formData.get("confirmation") ?? "").trim() !== "EXCLUIR") {
    const message = "Digite EXCLUIR para confirmar.";
    return rejectSubmission(formData, message, { confirmation: message });
  }

  const context = await requirePlatformAdmin();
  const admin = createAdminSupabaseClient();
  if (!admin) return rejectSubmission(formData, unavailable);

  // Apaga empresa e registros no banco, numa transação, e só depois arquivos e login: se o banco
  // recusar, nada some. Arquivo que falhar ao sair fica órfão, sem dono nem acesso.
  const { data, error } = await context.supabase.rpc("admin_purge_account", {
    p_reason: reason.data,
    p_user_id: userId.data,
  });
  if (error) return rejectSubmission(formData, databaseMessage(error.message));

  const files = readPurgedFiles(data);
  for (const [bucket, names] of files) {
    for (let start = 0; start < names.length; start += 100) {
      await admin.storage.from(bucket).remove(names.slice(start, start + 100));
    }
  }
  const { error: authError } = await admin.auth.admin.deleteUser(userId.data);
  if (authError) {
    await admin.auth.admin.updateUserById(userId.data, { ban_duration: indefiniteBan });
    return rejectSubmission(
      formData,
      "Os dados foram apagados, mas o login não saiu. A conta ficou bloqueada; tente excluir de novo.",
    );
  }
  revalidatePath(pagePath);
  return { message: "Conta e todos os dados dela foram apagados.", status: "success" };
}

/** Recusa que devolve o formulário preenchido, menos as senhas: elas nunca voltam na resposta. */
function actionWithoutPassword(
  formData: FormData,
  message: string,
  fieldErrors?: Record<string, string>,
): AdminActionState {
  const safe = new FormData();
  for (const [key, value] of formData.entries()) {
    if (key !== "password" && key !== "confirmPassword") safe.append(key, value);
  }
  return rejectSubmission(safe, message, fieldErrors);
}
