import express from "express";
import { occurrenceDataService } from "../services/occurrence-data-service.js";

export function createOccurrenceRouter({ requireAdminAuth, requireIntId }) {
  const router = express.Router();

  router.get("/occurrences/taxonomy", requireAdminAuth, async (_request, response, next) => {
    try {
      response.json(await occurrenceDataService.getTaxonomy());
    } catch (error) {
      next(error);
    }
  });

  router.post("/occurrences/classify", async (request, response, next) => {
    try {
      const { text } = request.body;
      if (!text || String(text).trim().length < 3) {
        response.status(400).json({ error: "Descricao obrigatoria para classificar." });
        return;
      }

      response.json(await occurrenceDataService.classifyText(String(text)));
    } catch (error) {
      next(error);
    }
  });

  router.get("/incidents/:id/classification", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await occurrenceDataService.getIncidentClassification(request.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.get("/incidents/:id/classification/history", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await occurrenceDataService.getIncidentHistory(request.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.post("/incidents/:id/reclassify", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      const { text } = request.body;
      if (!text || String(text).trim().length < 3) {
        response.status(400).json({ error: "Descricao obrigatoria para reclassificar." });
        return;
      }

      response.json(await occurrenceDataService.classifyIncident(request.params.id, String(text), request.admin.username));
    } catch (error) {
      next(error);
    }
  });

  router.patch("/incidents/:id/classification", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      const { finalClassification } = request.body;
      if (!finalClassification) {
        response.status(400).json({ error: "Classificacao final obrigatoria." });
        return;
      }

      response.json(await occurrenceDataService.saveFinalClassification(request.params.id, finalClassification, request.admin.username));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

