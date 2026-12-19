"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { SubmitButton } from "@/app/_components/submit-button";
import { CheckboxField, FormActions, TextField, ToggleCard } from "@/components/ui/field";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { FileField } from "@/components/ui/file-field";
import { Form } from "@/components/ui/form";
import { FormPanel } from "@/components/ui/form-panel";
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

/**
 * Modelo e dias só valem juntos: com um dos dois faltando, o servidor guardava o aviso
 * desligado e o que foi digitado sumia sem explicação.
 */
function validateTemplates(formData: FormData): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [template, days] of [
    ["templateBefore", "daysBefore"],
    ["templateOverdue", "daysAfter"],
  ] as const) {
    const hasTemplate = Boolean(String(formData.get(template) ?? "").trim());
    const hasDays = Number(formData.get(days) || 0) > 0;
    if (hasTemplate && !hasDays) errors[days] = "Informe os dias ou apague o modelo.";
    if (hasDays && !hasTemplate) errors[template] = "Informe o modelo ou deixe os dias em 0.";
  }
  return errors;
}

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
  // Quem já começou a configurar encontra o painel aberto; para os demais ele é só um convite.
  const configured = Boolean(
    settings?.enabled || hasToken || settings?.phone_number_id || settings?.template_due,
  );
  // Arquivo escolhido e ainda não salvo: a prévia o desenha num canvas.
  const [chosenFile, setChosenFile] = useState<File | null>(null);

  const previewImage =
    imageMode === "none" ? null : imageMode === "custom" ? customImageUrl : defaultMessageImage;

  return (
    <Form action={formAction} className="grid gap-4" state={state} validate={validateTemplates}>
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
              hint="Onde o cliente manda o comprovante. Ex.: (61) 90000-0000 ou contato@suaempresa.com.br"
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

      <FormPanel
        defaultOpen={configured}
        description={
          settings?.enabled
            ? "Ligado: todo dia às 9h, sem você precisar fazer nada."
            : "Avançado e opcional. Exige conta própria na Meta."
        }
        icon="phone"
        title="Envio automático pela Meta"
        tone={settings?.enabled ? "brand" : "violet"}
      >
        <div className="whatsapp-auto">
          <p className="text-muted text-sm">
            Todo dia às 9h (Brasília) o sistema avisa as cobranças pendentes dos clientes que você
            ativou na ficha de cada um. Precisa de empresa verificada, número próprio e modelos
            aprovados na Meta, que pode cobrar por mensagem.{" "}
            <a
              className="text-brand-strong font-bold underline"
              href="https://github.com/RDEsley/Fate-Light/blob/main/docs/whatsapp-setup.md"
              rel="noreferrer"
              target="_blank"
            >
              Ver o passo a passo
            </a>
          </p>
          <ToggleCard
            defaultChecked={sent.checkbox("enabled", settings?.enabled ?? false)}
            description="Exige o ID do número, o token e o modelo do dia do vencimento."
            name="enabled"
            title="Enviar lembretes automaticamente"
          />

          <div className="whatsapp-auto__group">
            <h3>Conta do WhatsApp Business</h3>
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
                label="Idioma dos modelos"
                maxLength={5}
                name="templateLanguage"
                optional
              />
              <TextField
                className="sm:col-span-2"
                hint="Use um token permanente de usuário do sistema. Ele é guardado à parte e nunca volta para a tela."
                label={
                  hasToken
                    ? "Token de acesso (já salvo; preencha só para trocar)"
                    : "Token de acesso"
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
          </div>

          <div className="whatsapp-auto__group">
            <h3>Modelos de mensagem</h3>
            <p className="text-muted text-sm">
              Crie o modelo na Meta com o texto sugerido e cole aqui só o <strong>nome</strong>{" "}
              dele. Vários serviços do mesmo cliente no mesmo dia viram uma só mensagem, com o valor
              somado.
            </p>
            <div className="form-grid sm:grid-cols-2">
              <TextField
                className="sm:col-span-2"
                defaultValue={sent.text("templateDue", settings?.template_due ?? "")}
                hint="Necessário para ligar o envio. Sai às 9h do dia do vencimento."
                label="Modelo: no dia do vencimento"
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
                label="Modelo: antes do vencimento"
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
                label="Modelo: cobrança em atraso"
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
          </div>
        </div>
      </FormPanel>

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
