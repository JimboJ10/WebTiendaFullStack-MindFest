import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function summarize(report) {
  const counts = report.metadata?.vulnerabilities;
  if (report.error || report.auditReportVersion !== 2 || !report.vulnerabilities ||
      !['total', 'high', 'critical'].every(key => Number.isInteger(counts?.[key]))) {
    throw Error('npm no devolvió una auditoría válida');
  }
  const alerts = new Map();
  for (const item of Object.values(report.vulnerabilities)) {
    for (const via of item.via) {
      // Las cadenas remiten a otro paquete del informe. Solo contar avisos originales.
      if (typeof via === 'string' || !['high', 'critical'].includes(via.severity)) continue;
      const key = via.name + ' ' + (via.url || via.source);
      alerts.set(key, via.severity);
    }
  }
  if (counts.high + counts.critical && !alerts.size) throw Error('Faltan detalles de los avisos');
  return { counts, alerts };
}

export function introduced(current, previous) {
  return [...current].filter(([key, severity]) =>
    !previous.has(key) || (severity === 'critical' && previous.get(key) !== 'critical'));
}

function audit(cwd) {
  const result = spawnSync('npm', ['audit', '--json', '--ignore-scripts', '--package-lock-only'], {
    cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 16 * 1024 * 1024
  });
  if (result.error || ![0, 1].includes(result.status)) throw Error('No se pudo ejecutar npm audit');
  return summarize(JSON.parse(result.stdout));
}

function main() {
  const { BASE_DIR, GITHUB_STEP_SUMMARY, GITHUB_EVENT_NAME } = process.env;
  const lines = ['## Dependencias de npm (incluye desarrollo)', ''];
  for (const app of ['backend', 'admin', 'tienda']) {
    try {
      const { counts, alerts } = audit(app);
      const previous = BASE_DIR ? audit(join(BASE_DIR, app)).alerts : new Map();
      const findings = introduced(alerts, previous);
      lines.push('### ' + app, 'Paquetes afectados ' + counts.total +
        ' · Altos ' + counts.high + ' · Críticos ' + counts.critical, '',
        BASE_DIR ? 'Avisos nuevos o agravados' : 'Avisos altos o críticos', '');
      for (const [key, severity] of findings) lines.push('- ' + severity + ' ' + key);
      if (!findings.length) lines.push('Sin avisos en esta selección.');
      if (findings.length && (BASE_DIR || GITHUB_EVENT_NAME === 'schedule')) process.exitCode = 1;
    } catch (error) {
      lines.push('Error de auditoría en ' + app);
      console.error(app, error.message);
      process.exitCode = 1;
    }
    lines.push('');
  }
  const summary = lines.join('\n');
  console.log(summary);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, summary);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
