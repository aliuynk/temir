import type { Env } from './env';
import type { Alert } from './guard';

/**
 * Tell the operator. Every alert is logged (Workers Logs keeps it, search "Temir alert"); with
 * ALERT_WEBHOOK_URL set it is also posted there. The body fits the service the URL points at:
 * ntfy (a phone notification, no account needed), Slack, Discord or Telegram; any other URL
 * gets JSON `{text, alerts}`.
 */
export async function notify(env: Env, alerts: Alert[]): Promise<void> {
  const target = (env.ALERT_WEBHOOK_URL ?? '').trim();
  if (!target || !alerts.length) return;
  const worst = alerts.some((a) => a.level === 'critical')
    ? 'critical'
    : alerts.some((a) => a.level === 'warn')
      ? 'warn'
      : 'info';
  const title =
    worst === 'critical'
      ? 'Temir: act now'
      : worst === 'warn'
        ? 'Temir: needs a look'
        : 'Temir: for your information';
  const text = alerts
    .map((a) => `${a.level === 'critical' ? '‼️' : '•'} ${a.message}`)
    .join('\n\n');
  try {
    const request = webhookRequest(target, title, text, alerts, worst);
    const response = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error(`Alert webhook answered ${response.status}`);
    await response.body?.cancel();
  } catch (error) {
    console.error(`Alert webhook failed: ${(error as Error).message}`);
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
