import { integrationRegistryService } from "./integration-registry-service.js";
import { externalDataIngestionService } from "./external-data-ingestion-service.js";

const AUTO_SYNC_PROVIDERS = new Set(["open_meteo", "cptec", "inmet_alerts", "inmet"]);

function parseSqliteDate(value) {
  if (!value) return null;
  const normalized = String(value).includes("T") ? String(value) : `${String(value).replace(" ", "T")}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isSourceDueForSync(source, now = new Date()) {
  if (!source?.isActive || !AUTO_SYNC_PROVIDERS.has(source.provider)) {
    return false;
  }

  const frequency = Number(source.updateFrequencyMinutes || 0);
  if (!frequency || frequency <= 0) {
    return false;
  }

  const lastAttempt = parseSqliteDate(source.lastSuccessAt || source.lastErrorAt);
  if (!lastAttempt) {
    return true;
  }

  return now.getTime() - lastAttempt.getTime() >= frequency * 60 * 1000;
}

export class ScheduledIntegrationService {
  constructor() {
    this.timer = null;
    this.running = false;
    this.lastRunAt = null;
    this.lastResult = null;
  }

  getStatus() {
    return {
      enabled: !!this.timer,
      running: this.running,
      intervalMs: this.intervalMs || null,
      lastRunAt: this.lastRunAt,
      lastResult: this.lastResult,
      autoSyncProviders: [...AUTO_SYNC_PROVIDERS],
    };
  }

  start({ intervalMs = Number(process.env.INTEGRATION_SCHEDULER_INTERVAL_MS || 5 * 60 * 1000) } = {}) {
    if (this.timer) {
      return this.getStatus();
    }

    this.intervalMs = intervalMs;
    this.timer = setInterval(() => {
      this.runDueSources({ trigger: "schedule" }).catch((error) => {
        console.error("Falha no scheduler de integracoes:", error);
      });
    }, intervalMs);
    this.timer.unref?.();
    return this.getStatus();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    return this.getStatus();
  }

  async listDueSources(now = new Date()) {
    const sources = await integrationRegistryService.listSources({ onlyActive: true });
    return sources.filter((source) => isSourceDueForSync(source, now));
  }

  async runDueSources({ limit = 4, trigger = "manual_due_sync" } = {}) {
    if (this.running) {
      return {
        skipped: true,
        reason: "scheduler_already_running",
        lastRunAt: this.lastRunAt,
      };
    }

    this.running = true;
    const startedAt = new Date().toISOString();
    const results = [];

    try {
      const dueSources = (await this.listDueSources()).slice(0, Number(limit || 4));
      for (const source of dueSources) {
        try {
          const result = await externalDataIngestionService.syncSource(source.id, { jobType: trigger });
          results.push({ provider: source.provider, ok: true, jobId: result.jobId });
        } catch (error) {
          results.push({ provider: source.provider, ok: false, error: error.message });
        }
      }

      this.lastRunAt = new Date().toISOString();
      this.lastResult = {
        startedAt,
        finishedAt: this.lastRunAt,
        processed: results.length,
        results,
      };
      return this.lastResult;
    } finally {
      this.running = false;
    }
  }
}

export const scheduledIntegrationService = new ScheduledIntegrationService();

