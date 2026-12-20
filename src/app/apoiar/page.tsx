import type { Metadata } from "next";
import Link from "next/link";

import { BrandMark } from "@/components/brand-mark";
import { JarArt } from "@/features/support/donation-art";
import { DonationPanel } from "@/features/support/donation-panel";
import { hasGuestCookie } from "@/lib/demo/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Apoiar o Fate Light",
  description: "Doação voluntária por Pix ao desenvolvedor do Fate Light.",
};

/**
 * A página é pública (a landing também aponta para ela), mas quem chega de dentro do sistema,
 * com conta ou como visitante, volta para o painel e não para a landing.
 */
async function resolveBackLink() {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();
  const insideApp = typeof data?.claims?.sub === "string" || (await hasGuestCookie());
  return insideApp
    ? ({ href: "/dashboard", label: "Voltar ao painel" } as const)
    : ({ href: "/", label: "Voltar ao início" } as const);
}

export default async function SupportPage() {
  const back = await resolveBackLink();

  return (
    <main className="min-h-screen px-4 py-5 sm:px-7 sm:py-8">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between gap-4">
          <BrandMark />
          <Link
            className="text-brand-strong flex min-h-11 items-center text-sm font-bold whitespace-nowrap hover:underline"
            href={back.href}
          >
            {back.label}
          </Link>
        </div>

        <JarArt className="mx-auto mt-6 size-36" />
        <h1 className="mt-4 text-3xl font-black tracking-tight">Apoiar o Fate Light</h1>
        <p className="text-muted mt-3 text-sm leading-7">
          Usar o Fate Light não custa nada. Se ele ajuda a sua rotina e você quiser retribuir o
          trabalho de quem o desenvolve e mantém, pode doar qualquer valor por Pix.
        </p>
        <p className="text-muted mt-2 text-sm leading-7">
          A doação é opcional, não libera nenhuma função e não muda nada na sua conta: o sistema é o
          mesmo para quem doa e para quem não doa.
        </p>

        <DonationPanel />

        <p className="text-muted mt-5 text-xs leading-6">
          O pagamento acontece no app do seu banco. O Fate Light não registra a doação, não coleta
          dados de pagamento e não fica sabendo quem doou nem quanto. Doou por engano? Escreva para{" "}
          <a
            className="text-brand-strong font-bold hover:underline"
            href="mailto:richardesleyso@gmail.com"
          >
            richardesleyso@gmail.com
          </a>{" "}
          que o valor é devolvido.
        </p>
      </div>
    </main>
  );
}
