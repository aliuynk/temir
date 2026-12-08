import type { Env } from './env';
import type { Alert } from './guard';

/**
 * Tell the operator. Every alert is logged (Workers Logs keeps it, search "Temir alert"). With
 * ALERT_EMAIL_TO set it is also emailed through Cloudflare Email Sending, which the free plan
 * allows to addresses verified in the account. With ALERT_WEBHOOK_URL set it is also posted
 * there, in the shape the service expects: ntfy, Slack, Discord or Telegram; any other URL gets
 * JSON `{text, alerts}`. (ntfy.sh can refuse anonymous posts from Workers' shared addresses
 * with 429; an access token in the URL, `?auth=…`, avoids that.)
 */
export async function notify(env: Env, alerts: Alert[]): Promise<boolean> {
  if (!alerts.length) return false;
  const message = composeAlert(alerts);
  const sent = await Promise.all([toEmail(env, message), toWebhook(env, alerts, message)]);
  // True when at least one channel took it.
  return sent.some(Boolean);
}

export function composeAlert(alerts: Alert[]): {
  level: Alert['level'];
  title: string;
  subject: string;
  text: string;
} {
  const level = alerts.some((a) => a.level === 'critical')
    ? 'critical'
    : alerts.some((a) => a.level === 'warn')
      ? 'warn'
      : 'info';
  const title =
    level === 'critical'
      ? 'Temir: act now'
      : level === 'warn'
        ? 'Temir: needs a look'
        : 'Temir: for your information';
  const first = alerts[0]!.message.split(/(?<=[.:])\s/)[0]!.replace(/[.:]$/, '');
  const subject =
    alerts.length === 1
      ? `${title}: ${first.length > 90 ? `${first.slice(0, 89)}…` : first}`
      : `${title}: ${alerts.length} alerts`;
  const text = alerts
    .map((a) => `${a.level === 'critical' ? '‼️' : '•'} ${a.message}`)
    .join('\n\n');
  return { level, title, subject, text };
}

/** Sender of alert email: ALERT_EMAIL_FROM, else alerts@alerts.<host of PUBLIC_URL>. */
export function alertSender(env: Pick<Env, 'ALERT_EMAIL_FROM' | 'PUBLIC_URL'>): string | null {
  const set = (env.ALERT_EMAIL_FROM ?? '').trim();
  if (set) return set;
  try {
    return env.PUBLIC_URL ? `alerts@alerts.${new URL(env.PUBLIC_URL).hostname}` : null;
  } catch {
    return null;
  }
}

async function toEmail(env: Env, message: ReturnType<typeof composeAlert>): Promise<boolean> {
  const to = (env.ALERT_EMAIL_TO ?? '').trim();
  if (!to) return false;
  const from = alertSender(env);
  if (!env.EMAIL || !from) {
    console.error('Alert email is not set up: it needs the EMAIL binding and a sender address.');
    return false;
  }
  try {
    await env.EMAIL.send({
      to,
      from: { email: from, name: 'Temir alerts' },
      subject: message.subject,
      text: `${message.text}\n\n—\nTemir's hourly money check. Run \`pnpm ops alerts\` for the full list.`,
    });
    return true;
  } catch (error) {
    const code = (error as { code?: string }).code;
    console.error(`Alert email failed: ${code ? `${code} ` : ''}${(error as Error).message}`);
    return false;
  }
}

async function toWebhook(
  env: Env,
  alerts: Alert[],
  message: ReturnType<typeof composeAlert>,
): Promise<boolean> {
  const target = (env.ALERT_WEBHOOK_URL ?? '').trim();
  if (!target) return false;
  try {
    const request = webhookRequest(target, message.title, message.text, alerts, message.level);
    const response = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error(`Alert webhook answered ${response.status}`);
    await response.body?.cancel();
    return response.ok;
  } catch (error) {
    console.error(`Alert webhook failed: ${(error as Error).message}`);
    return false;
  }
}

export function webhookRequest(
  target: string,
  title: string,
  text: string,
  alerts: Alert[],
  level: Alert['level'],
): { url: string; headers: Record<string, string>; body: string } {
  const url = new URL(target);
  if (url.hostname === 'ntfy.sh' || url.hostname.startsWith('ntfy.'))
    return {
      url: target,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        title,
        priority: level === 'critical' ? 'urgent' : level === 'warn' ? 'high' : 'default',
        tags:
          level === 'critical'
            ? 'rotating_light'
            : level === 'warn'
              ? 'warning'
              : 'information_source',
      },
      body: text,
    };
  if (url.hostname === 'hooks.slack.com')
    return {
      url: target,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `*${title}*\n${text}` }),
    };
  if (/(^|\.)discord(app)?\.com$/.test(url.hostname))
    return {
      url: target,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: `**${title}**\n${text}`.slice(0, 2000) }),
    };
  if (url.hostname === 'api.telegram.org') {
    // https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>
    const chat = url.searchParams.get('chat_id');
    url.searchParams.delete('chat_id');
    return {
      url: url.toString(),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: `${title}\n\n${text}`.slice(0, 4000) }),
    };
  }
  return {
    url: target,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: `${title}\n\n${text}`, alerts }),
  };
}
