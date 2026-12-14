import { platformConfig, type PlatformEnvVars } from "@config/platform.config";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
}

type EmailEnv = Pick<PlatformEnvVars, "EMAIL_API_KEY" | "EMAIL_FROM">;

const EMAIL_PROVIDER_ENDPOINT = "https://api.resend.com/emails";

/**
 * Clean email service wrapper using the configured Email provider credentials
 * from `platform.config.ts` (`EMAIL_API_KEY`, `EMAIL_FROM`).
 */
export function createEmailService(env: EmailEnv) {
  async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
    const response = await fetch(EMAIL_PROVIDER_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.EMAIL_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown email error");
      return {
        ok: false,
        error: `Email provider error (${response.status}): ${errorText}`,
      };
    }

    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return {
      ok: true,
      providerMessageId: data.id,
    };
  }

  async function sendPasswordResetEmail(params: {
    to: string;
    name: string;
    resetToken: string;
  }): Promise<SendEmailResult> {
    const subject = `إعادة تعيين كلمة المرور - ${platformConfig.appName}`;
    const text = [
      `مرحباً ${params.name}،`,
      "",
      "لقد تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك.",
      "استخدم الرمز التالي لإتمام عملية إعادة التعيين (صالح لمدة 30 دقيقة):",
      params.resetToken,
      "",
      "إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة.",
    ].join("\n");

    const html = `
      <div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
        <h2>إعادة تعيين كلمة المرور</h2>
        <p>مرحباً ${params.name}،</p>
        <p>لقد تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في <strong>${platformConfig.appName}</strong>.</p>
        <p>استخدم الرمز التالي لإتمام عملية إعادة التعيين (صالح لمدة 30 دقيقة):</p>
        <pre style="background: #f3f4f6; padding: 12px; border-radius: 6px; direction: ltr; text-align: left; overflow-x: auto;">${params.resetToken}</pre>
        <p>إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة بأمان.</p>
      </div>
    `.trim();

    return sendEmail({
      to: params.to,
      subject,
      html,
      text,
    });
  }

  return {
    sendEmail,
    sendPasswordResetEmail,
  };
}
