import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccountShell } from "@/app/_components/account-shell";
import { SettingsTabs } from "@/app/_components/settings-tabs";
import { MotionSettings } from "@/components/motion-settings";
import { StatusToast } from "@/components/ui/toaster";
import { Icon } from "@/components/ui/icon";
import { fallbackAlertOffsets } from "@/features/alerts/offsets";
import { avatarObjectPath } from "@/features/profile/avatar";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";
import { getInitials } from "@/lib/profile/initials";

import { AlertPreferences } from "./alert-preferences";
import { AvatarForm } from "./avatar-form";
import { ChangePasswordForm } from "./change-password-form";
import { LifecycleRequestPanel } from "./lifecycle-request-panel";
import { ProfileForm } from "./profile-form";
import { ProfileSections } from "./profile-sections";
import { SupportContactPanel } from "./support-contact-panel";

export const metadata: Metadata = { title: "Perfil" };

type ProfilePageProps = {
  searchParams: Promise<{ status?: string }>;
};

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const { supabase, userId } = await requireWorkspaceContext();
  const [
    { data: claimsData },
    { data: profile, error },
    { data: lifecycleRequests, error: lifecycleError },
    { data: settings },
    { data: avatar },
  ] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("profiles")
      .select("full_name, phone, locale, timezone")
      .eq("id", userId)
      .single(),
    supabase.rpc("get_current_account_lifecycle_requests"),
    supabase.from("workspace_settings").select("default_alert_offsets").maybeSingle(),
    // Sem foto, o Storage responde erro e a interface fica nas iniciais.
    supabase.storage.from("profile-avatars").createSignedUrl(avatarObjectPath(userId), 300),
  ]);

  if (error || lifecycleError || !profile) {
    redirect("/auth/error");
  }

  const { status } = await searchParams;
  const email = typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : "";
  const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: profile.timezone,
  });
  const requests = lifecycleRequests.map((request) => ({
    requestId: request.request_id,
    requestedAt: request.requested_at,
    requestedAtLabel: dateFormatter.format(new Date(request.requested_at)),
    requestType: request.request_type === "deletion" ? ("deletion" as const) : ("export" as const),
    status: request.status,
  }));

  return (
    <AccountShell
      description="Seus dados pessoais, preferências de uso e solicitações de privacidade."
      title="Perfil"
    >
      <div className="settings-layout">
        <aside className="settings-layout__nav">
          <SettingsTabs />
        </aside>

        <div className="settings-layout__content">
          {status === "workspace-created" ? (
            <StatusToast
              message="Workspace criado. Seus aceites e preferências foram registrados na mesma operação."
              tone="success"
            />
          ) : null}

          <ProfileSections
            sections={[
              {
                content: (
                  <section className="panel-card">
                    <div className="section-heading mb-4">
                      <span className="section-heading__icon bg-brand-soft text-brand-strong">
                        <Icon name="user" />
                      </span>
                      <div>
                        <h2>Dados do perfil</h2>
                        <p>Identificação e localização usadas em todo o sistema.</p>
                      </div>
                    </div>
                    <div className="profile-overview">
                      {avatar?.signedUrl ? (
                        // URL assinada e curta: o otimizador de imagens não a cacheia (ADR-0003).
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          alt="Sua foto de perfil"
                          className="profile-overview__avatar profile-overview__avatar--photo"
                          src={avatar.signedUrl}
                        />
                      ) : (
                        <span className="profile-overview__avatar">
                          {getInitials(profile.full_name)}
                        </span>
                      )}
                      <span className="min-w-0">
                        <strong className="block truncate text-lg">{profile.full_name}</strong>
                        <span className="text-muted block truncate text-sm">{email}</span>
                      </span>
                      <AvatarForm hasAvatar={Boolean(avatar?.signedUrl)} />
                    </div>
                    <ProfileForm email={email} profile={profile} />
                  </section>
                ),
                id: "dados",
              },
              {
                content: (
                  <AlertPreferences
                    offsets={settings?.default_alert_offsets ?? fallbackAlertOffsets}
                  />
                ),
                id: "alertas",
              },
              { content: <ChangePasswordForm />, id: "seguranca" },
              { content: <SupportContactPanel />, id: "suporte" },
              { content: <MotionSettings />, id: "experiencia" },
              { content: <LifecycleRequestPanel requests={requests} />, id: "privacidade" },
            ]}
          />
        </div>
      </div>
    </AccountShell>
  );
}
