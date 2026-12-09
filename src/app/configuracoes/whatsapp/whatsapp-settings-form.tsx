"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { CheckboxField, FormActions, TextField, ToggleCard } from "@/components/ui/field";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { IntegerField } from "@/components/ui/integer-field";
import { UnsavedChangesBar } from "@/components/ui/unsaved-changes";
import {
  defaultMessageImage,
  maxMessageImageBytes,
  type MessageImageMode,
} from "@/features/whatsapp/message-image";
import {
  manualReminderText,
  previewReminderText,
  suggestedTemplateBodies,
} from "@/features/whatsapp/template";
import { initialActionState, submittedValues } from "@/lib/forms/action-state";

import { updateWhatsAppSettings } from "./actions";
import { WhatsAppFormatted, WhatsAppTime } from "@/app/cobrancas/whatsapp-reminder-button";

import { TemplateGuideCard } from "./template-guide-card";

function sample(pixKey: string) {
  return {
    amount: 1800,
    contactName: "Ester Souza",
    description: "Site, Gestão e Criativo",
    dueDate: "2026-12-10",
    headerImageUrl: null,
    pixKey: pixKey || null,
  };
}

export type WhatsAppSettings = {
  days_after: number;
  days_before: number;
  enabled: boolean;
  header_image_url: string | null;
  message_footer: string | null;
  message_image: MessageImageMode;
  phone_number_id: string | null;
  pix_key: string | null;
  support_contact: string | null;
  template_before: string | null;
  template_due: string | null;
  template_language: string;
  template_overdue: string | null;
};

type FormProps = {
  /** Imagem já enviada pelo usuário (URL assinada), se houver. */
  customImageUrl: string | null;
  hasToken: boolean;
  readOnly: boolean;
  settings: WhatsAppSettings | null;
};

/**
 * "Descartar" na barra de alterações remonta o formulário: tudo volta ao que está salvo,
 * inclusive os campos controlados da prévia.
 */
export function WhatsAppSettingsForm(props: FormProps) {
  const [version, setVersion] = useState(0);
  return (
    <SettingsForm key={version} onDiscard={() => setVersion((value) => value + 1)} {...props} />
  );
}

function SettingsForm({
  customImageUrl,
  hasToken,
  onDiscard,
  readOnly,
  settings,
}: FormProps & { onDiscard: () => void }) {
  const [state, formAction] = useActionState(updateWhatsAppSettings, initialActionState);
  const sent = submittedValues(state);
  const [pixKey, setPixKey] = useState(sent.text("pixKey", settings?.pix_key ?? ""));
  const [supportContact, setSupportContact] = useState(
    sent.text("supportContact", settings?.support_contact ?? ""),
  );
  const [footer, setFooter] = useState(sent.text("messageFooter", settings?.message_footer ?? ""));
  const [imageMode, setImageMode] = useState(
    sent.text("messageImage", settings?.message_image ?? "default"),
  );
  // Arquivo escolhido e ainda não salvo: a prévia o desenha num canvas.
  const [chosenFile, setChosenFile] = useState<File | null>(null);

  const previewImage =
    imageMode === "none" ? null : imageMode === "custom" ? customImageUrl : defaultMessageImage;

  return (
    <Form action={formAction} className="grid gap-4" state={state}>
      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-positive-soft text-positive">
            <Icon name="send" />
          </span>
          <div>
            <h2>Mensagem de cobrança</h2>
            <p>
              Em Cobranças e na ficha do cliente, o botão <strong>Cobrar</strong> monta esta
              mensagem com nome, serviço, valor e vencimento e abre a conversa no seu WhatsApp.
            </p>
          </div>
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="form-grid content-start">
            <TextField
              defaultValue={pixKey}
              hint="Aparece na mensagem para o cliente pagar. Pode ser CPF/CNPJ, e-mail, telefone ou chave aleatória."
              label="Chave PIX"
              maxLength={140}
              name="pixKey"
              onValueChange={setPixKey}
              optional
            />
            <TextField
              defaultValue={supportContact}
              hint="Onde o cliente manda o comprovante. Ex.: (61) 99044-8973 ou contato@suaempresa.com.br"
              label="Canal para o comprovante"
              maxLength={200}
              name="supportContact"
              onValueChange={setSupportContact}
              optional
            />
            <TextField
              defaultValue={footer}
              hint="Última linha da mensagem, em itálico, como o rodapé dos modelos da Meta. Ex.: Mensagem automática."
              label="Rodapé"
              maxLength={80}
              name="messageFooter"
              onValueChange={setFooter}
              optional
              placeholder="Mensagem automática."
            />
            <ChoiceChips
              defaultValue={imageMode}
              label="Imagem da mensagem"
              name="messageImage"
              onValueChange={setImageMode}
              options={[
                { label: "Padrão", value: "default" },
                { label: "Minha imagem", value: "custom" },
                { label: "Sem imagem", value: "none" },
              ]}
            />
            {imageMode === "custom" ? (
              <FileField
                accept="image/png,image/jpeg,image/webp"
                hint={
                  customImageUrl
                    ? "Já existe uma imagem sua salva. Escolha outro arquivo só para trocar."
                    : "PNG, JPG ou WebP de até 2 MB. Formato largo, como 1200 × 628, fica melhor."
                }
                label={customImageUrl ? "Trocar a imagem" : "Arquivo da imagem"}
                maxBytes={maxMessageImageBytes}
                name="messageImageFile"
                onFileChange={setChosenFile}
                optional={Boolean(customImageUrl)}
                tooLargeMessage="A imagem precisa ter até 2 MB."
              />
            ) : null}
          </div>
          <figure className="whatsapp-preview">
            <figcaption className="whatsapp-preview__caption">Como o cliente recebe</figcaption>
            <div className="whatsapp-preview__bubble">
              {imageMode === "custom" && chosenFile ? (
                <ChosenImagePreview file={chosenFile} />
              ) : previewImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- imagem do app ou URL assinada de curta duração; o otimizador não serve a segunda.
                <img alt="" className="whatsapp-preview__image" src={previewImage} />
              ) : null}
              <p className="whatsapp-preview__text">
                <WhatsAppFormatted
                  text={manualReminderText("due", {
                    amount: 1800,
                    contactName: "Ester",
                    description: "Gestão de tráfego",
                    dueDate: "2026-12-10",
                    footer: footer || null,
                    pixKey: pixKey || null,
                    supportContact: supportContact || null,
                  })}
                />
              </p>
              <WhatsAppTime />
            </div>
          </figure>
        </div>
      </section>

      <div className="whatsapp-note">
        <strong>Envio automático pela Meta · avançado</strong>
        <p>
          Exige conta própria na Meta, com empresa verificada, número próprio, modelos aprovados e
          token, e a Meta pode cobrar por mensagem. Enquanto isso não estiver pronto, deixe
          desligado e use o botão Cobrar.{" "}
          <a
            className="underline"
            href="https://github.com/RDEsley/Fate-Light/blob/main/docs/whatsapp-setup.md"
            rel="noreferrer"
            target="_blank"
          >
            Ver o passo a passo
          </a>
        </p>
      </div>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-positive-soft text-positive">
            <Icon name="phone" />
          </span>
          <div>
            <h2>Envio automático</h2>
            <p>
              Todo dia às 9h (Brasília) o sistema avisa as cobranças pendentes dos clientes que você
              ativou na ficha de cada um. Cobrança paga ou cancelada não recebe lembrete.
            </p>
          </div>
        </div>
        <ToggleCard
          defaultChecked={sent.checkbox("enabled", settings?.enabled ?? false)}
          description="Exige o ID do número, o token e o nome do modelo do dia do vencimento."
          name="enabled"
          title="Enviar lembretes automaticamente"
        />
      </section>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-brand-soft text-brand-strong">
            <Icon name="link" />
          </span>
          <div>
            <h2>Conta do WhatsApp Business</h2>
            <p>
              Dados da API oficial da Meta (WhatsApp Cloud API). Sem eles nada é enviado; o passo a
              passo para obtê-los está em <strong>docs/whatsapp-setup.md</strong>.
            </p>
          </div>
        </div>
        <div className="form-grid sm:grid-cols-2">
          <TextField
            defaultValue={sent.text("phoneNumberId", settings?.phone_number_id ?? "")}
            hint="Número longo mostrado como “Phone number ID” em WhatsApp → Configuração da API. Não é o telefone."
            inputMode="numeric"
            label="ID do número"
            maxLength={32}
            name="phoneNumberId"
            optional
          />
          <TextField
            defaultValue={sent.text("templateLanguage", settings?.template_language ?? "pt_BR")}
            hint="Idioma em que os templates foram aprovados."
            label="Idioma dos templates"
            maxLength={5}
            name="templateLanguage"
            required
          />
          <TextField
            className="sm:col-span-2"
            hint="Use um token permanente de usuário do sistema. Ele é guardado à parte e nunca volta para a tela."
            label={
              hasToken ? "Token de acesso (já salvo; preencha só para trocar)" : "Token de acesso"
            }
            maxLength={1024}
            name="accessToken"
            optional
            placeholder={hasToken ? "••••••••••••" : undefined}
          />
          <TextField
            className="sm:col-span-2"
            defaultValue={sent.text("headerImageUrl", settings?.header_image_url ?? "")}
            hint="Só para o envio automático: a Meta busca a imagem do cabeçalho do modelo neste endereço público https://. O botão Cobrar usa a imagem escolhida em Mensagem de cobrança."
            label="Imagem do cabeçalho do modelo"
            maxLength={1000}
            name="headerImageUrl"
            optional
          />
          {hasToken ? (
            <CheckboxField className="sm:col-span-2" name="removeToken">
              Remover o token salvo (os lembretes param até salvar outro)
            </CheckboxField>
          ) : null}
        </div>
      </section>

      <section className="panel-card">
        <div className="section-heading mb-5">
          <span className="section-heading__icon bg-violet-soft text-violet">
            <Icon name="mail" />
          </span>
          <div>
            <h2>Mensagens</h2>
            <p>
              A Meta só deixa o sistema enviar mensagens automáticas a partir de modelos que ela
              aprova antes. O campo de cada mensagem pede apenas o <strong>nome</strong> do modelo
              que você criou lá, nunca o texto. O texto fica no botão “Ver o texto para cadastrar na
              Meta”.
            </p>
          </div>
        </div>

        <div className="whatsapp-note mb-5">
          <strong>Várias cobranças do mesmo cliente</strong>
          <p>
            O valor vem sozinho da cobrança, já com desconto e custos adicionais (o total a pagar).
            Se o cliente tem vários serviços vencendo no <em>mesmo dia</em>, ele recebe{" "}
            <strong>uma só mensagem</strong>, com os serviços listados e o valor somado. Se vencem
            em dias diferentes, cada dia gera sua própria mensagem.
          </p>
        </div>

        <div className="form-grid sm:grid-cols-2">
          <TextField
            className="sm:col-span-2"
            defaultValue={sent.text("templateDue", settings?.template_due ?? "")}
            hint="Obrigatório. Aviso enviado às 9h do dia do vencimento."
            label="Nome do modelo — dia do vencimento"
            maxLength={512}
            name="templateDue"
            optional
            placeholder="ex.: cobranca_vencimento"
          />
          <TemplateGuideCard
            body={suggestedTemplateBodies.due}
            preview={previewReminderText("due", sample(pixKey))}
          />

          <TextField
            defaultValue={sent.text("templateBefore", settings?.template_before ?? "")}
            hint="Opcional. Deixe vazio para não avisar antes."
            label="Nome do modelo — antes do vencimento"
            maxLength={512}
            name="templateBefore"
            optional
            placeholder="ex.: cobranca_lembrete"
          />
          <IntegerField
            defaultValue={sent.text("daysBefore", String(settings?.days_before ?? 0))}
            hint="Quantos dias antes. 0 desliga este aviso."
            label="Dias antes do vencimento"
            max={15}
            name="daysBefore"
          />
          <TemplateGuideCard
            body={suggestedTemplateBodies.before}
            preview={previewReminderText("before", sample(pixKey))}
          />

          <TextField
            defaultValue={sent.text("templateOverdue", settings?.template_overdue ?? "")}
            hint="Opcional. Deixe vazio para não cobrar atraso."
            label="Nome do modelo — cobrança em atraso"
            maxLength={512}
            name="templateOverdue"
            optional
            placeholder="ex.: cobranca_atraso"
          />
          <IntegerField
            defaultValue={sent.text("daysAfter", String(settings?.days_after ?? 0))}
            hint="Quantos dias depois. 0 desliga este aviso."
            label="Dias depois do vencimento"
            max={30}
            name="daysAfter"
          />
          <TemplateGuideCard
            body={suggestedTemplateBodies.overdue}
            preview={previewReminderText("overdue", sample(pixKey))}
          />
        </div>
      </section>

      {readOnly ? null : <UnsavedChangesBar onDiscard={onDiscard} state={state} />}
      {readOnly ? null : (
        <FormActions className="form-actions--page">
          <SubmitButton idleLabel="Salvar configuração" />
        </FormActions>
      )}
    </Form>
  );
}

/**
 * Prévia do arquivo antes do envio. Desenha a imagem num canvas em vez de pôr o arquivo do
 * usuário no `src` de um `<img>`: o navegador decodifica o arquivo e nada dele vira HTML.
 */
function ChosenImagePreview({ file }: { file: File }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    createImageBitmap(file)
      .then((bitmap) => {
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return bitmap.close();
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
        bitmap.close();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [file]);

  return <canvas aria-hidden="true" className="whatsapp-preview__image" ref={canvasRef} />;
}
