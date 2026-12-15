import type { ReactNode } from "react";

import { getAttentionItems } from "@/features/alerts/attention";
import { isPlatformAdmin } from "@/features/platform-admin/guard";
import { avatarObjectPath } from "@/features/profile/avatar";
import { requireWorkspaceContext } from "@/lib/auth/workspace-context";

import { AppFrame } from "./app-frame";

type AccountShellProps = {
  actions?: ReactNode;
  children: ReactNode;
  description: string;
  title: string;
};

export async function AccountShell({ actions, children, description, title }: AccountShellProps) {
  const context = await requireWorkspaceContext();
  const [attention, { data: avatar }, platformAdmin] = await Promise.all([
    getAttentionItems(context),
    // Sem foto (ou no modo visitante) o Storage responde erro e o topo fica nas iniciais.
    context.supabase.storage
      .from("profile-avatars")
      .createSignedUrl(avatarObjectPath(context.userId), 300),
    isPlatformAdmin(context),
  ]);

  return (
    <AppFrame
      actions={actions}
      attentionItems={attention.items}
      attentionTotal={attention.total}
      avatarUrl={avatar?.signedUrl ?? null}
      description={description}
      fullName={context.fullName}
      guest={context.guest}
      platformAdmin={platformAdmin}
      title={title}
      workspaceName={context.workspaceName}
    >
      {children}
    </AppFrame>
  );
}
