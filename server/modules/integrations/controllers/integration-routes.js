import express from "express";
import { integrationRegistryService } from "../services/integration-registry-service.js";
import { externalDataIngestionService } from "../services/external-data-ingestion-service.js";
import { scheduledIntegrationService } from "../services/scheduled-integration-service.js";
import {
  disasterHistoryService,
  forecastService,
  landUseService,
  observationService,
  officialWarningService,
  tideService,
} from "../services/query-services.js";
import { riskDataService } from "../services/risk-data-service.js";

export function createIntegrationRouter({ requireAdminAuth }) {
  const router = express.Router();

  router.get("/integrations/sources", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await integrationRegistryService.listSources(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/integrations/sources/:id", requireAdminAuth, async (request, response, next) => {
    try {
      const source = await integrationRegistryService.getSource(request.params.id);
      if (!source) {
        response.status(404).json({ error: "Fonte nao encontrada." });
        return;
      }
      response.json(source);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/integrations/sources/:id/status", requireAdminAuth, async (request, response, next) => {
    try {
      const source = await integrationRegistryService.updateStatus(request.params.id, request.body);
      if (!source) {
        response.status(404).json({ error: "Fonte nao encontrada." });
        return;
      }
      response.json(source);
    } catch (error) {
      next(error);
    }
  });

  router.post("/integrations/sources/:id/sync", requireAdminAuth, async (request, response, next) => {
    try {
      response.status(202).json(await externalDataIngestionService.syncSource(request.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.get("/integrations/status", requireAdminAuth, async (_request, response, next) => {
    try {
      response.json(await integrationRegistryService.getStatus());
    } catch (error) {
      next(error);
    }
  });

  router.get("/integrations/jobs", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await externalDataIngestionService.listJobs(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/integrations/jobs/:id", requireAdminAuth, async (request, response, next) => {
    try {
      const job = await externalDataIngestionService.getJob(request.params.id);
      if (!job) {
        response.status(404).json({ error: "Job nao encontrado." });
        return;
      }
      response.json(job);
    } catch (error) {
      next(error);
    }
  });

  router.get("/integrations/scheduler/status", requireAdminAuth, async (_request, response) => {
    response.json(scheduledIntegrationService.getStatus());
  });

  router.post("/integrations/scheduler/run-due", requireAdminAuth, async (request, response, next) => {
    try {
      response.status(202).json(await scheduledIntegrationService.runDueSources(request.body || {}));
    } catch (error) {
      next(error);
    }
  });

  router.get("/observations", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await observationService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/observations/latest", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await observationService.latest(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/observations/rain/accumulated", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await observationService.rainAccumulated(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/observations/stations", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await observationService.stations(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/forecasts", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await forecastService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/forecasts/weather", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await forecastService.list({ ...request.query, type: request.query.type || "hourly" }));
    } catch (error) {
      next(error);
    }
  });

  router.get("/forecasts/marine", requireAdminAuth, async (_request, response) => {
    response.json({
      data: [],
      status: "pending_configuration",
      message: "Previsao marinha preparada para Open-Meteo Marine/DHN, aguardando sincronizacao especifica.",
    });
  });

  router.get("/warnings", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await officialWarningService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/warnings/active", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await officialWarningService.list({ ...request.query, onlyActive: true }));
    } catch (error) {
      next(error);
    }
  });

  router.post("/warnings/:id/create-municipal-alert", requireAdminAuth, async (request, response, next) => {
    try {
      const alert = await officialWarningService.createMunicipalAlert(request.params.id);
      if (!alert) {
        response.status(404).json({ error: "Alerta nao encontrado." });
        return;
      }
      response.status(201).json(alert);
    } catch (error) {
      next(error);
    }
  });

  router.get("/tides", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await tideService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.post("/tides/import", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await tideService.importTideTable(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.get("/disaster-history", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await disasterHistoryService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.post("/disaster-history/import", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await disasterHistoryService.importDisasters(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.get("/land-use", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await landUseService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.post("/land-use/import", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await landUseService.importLayer(request.body));
    } catch (error) {
      next(error);
    }
  });

  router.get("/territory/municipality-boundary", requireAdminAuth, async (_request, response) => {
    response.json({
      data: [],
      status: "pending_configuration",
      message: "Camada territorial IBGE preparada. Geometria municipal exige importacao geoespacial/GeoJSON.",
    });
  });

  router.get("/territory/census-sectors", requireAdminAuth, async (_request, response) => {
    response.json({
      data: [],
      status: "pending_configuration",
      message: "Setores censitarios preparados. Configure importacao territorial IBGE.",
    });
  });

  router.get("/risk/data/rain-by-neighborhood", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(
        await riskDataService.getRainAccumulatedByNeighborhood(request.query.neighborhoodId, request.query)
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/risk/data/active-warnings", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await riskDataService.getActiveWarningsByNeighborhood(request.query.neighborhoodId));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
