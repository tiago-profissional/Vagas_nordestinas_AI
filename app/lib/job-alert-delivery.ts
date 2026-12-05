import type { RowDataPacket } from "mysql2/promise";

import { getAuthPool } from "./auth";
import { hasConsent } from "./consents";
import { isAlertDue, jobMatchesAlert, type AlertJob } from "./job-alert-rules";
import type { JobAlertRow } from "./job-alerts";

/**
 * Card #57: PONTO DE EXTENSÃO para o envio dos alertas. Nada aqui envia
 * e-mail e nenhuma rota chama esta função ainda.
 *
 * Para ligar o envio no futuro:
 *  1. implementar um AlertSender (ex.: com o nodemailer já usado na
 *     recuperação de senha, lendo SMTP_* do ambiente, nunca de arquivo);
 *  2. chamar deliverDueAlerts() a partir de um agendador (cron) protegido;
 *  3. incluir no e-mail um link para pausar os alertas.
 */

export type AlertSender = (message: {
  userId: number;
  alertId: number;
  alertName: string;
  jobs: AlertJob[];
}) => Promise<void>;

export async function deliverDueAlerts(
  loadRecentJobs: (since: Date) => Promise<AlertJob[]>,
  send: AlertSender,
  now = new Date(),
) {
  const pool = getAuthPool();
  const [alerts] = await pool.execute<(JobAlertRow & RowDataPacket)[]>(
    "SELECT * FROM portal_job_alerts WHERE active = 1 ORDER BY id LIMIT 1000",
  );
  let sent = 0;
  for (const alert of alerts) {
    const state = { active: Number(alert.active) === 1, frequency: alert.frequency, last_sent_at: alert.last_sent_at };
    if (!isAlertDue(state, now)) continue;
    // Confere o consentimento na hora do envio, não só na criação.
    if (!(await hasConsent(alert.user_id, "alerts"))) continue;
    const since = alert.last_sent_at ? new Date(alert.last_sent_at) : new Date(now.getTime() - 7 * 24 * 3600 * 1000);
    const jobs = (await loadRecentJobs(since)).filter((job) => jobMatchesAlert(job, alert));
    if (jobs.length === 0) continue;
    await send({ userId: alert.user_id, alertId: alert.id, alertName: alert.name, jobs: jobs.slice(0, 20) });
    await pool.execute("UPDATE portal_job_alerts SET last_sent_at = ? WHERE id = ?", [now, alert.id]);
    sent += 1;
  }
  return sent;
}
