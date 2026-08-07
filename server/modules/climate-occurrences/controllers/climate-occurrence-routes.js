import express from "express";
import multer from "multer";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { climateOccurrenceService } from "../services/climate-occurrence-service.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const uploadsDir = join(__dirname, "../../../../data/uploads");
mkdirSync(uploadsDir, { recursive: true });

const photoUpload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_request, file, cb) => {
      const ext = (file.originalname.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      cb(null, `occ-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_request, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Apenas imagens JPG, PNG ou WEBP sao permitidas."));
  },
});

function parseMultipartBody(body) {
  return {
    ...body,
    isAnonymousPublicly: body.isAnonymousPublicly === "true" || body.isAnonymousPublicly === true,
    latitude: body.latitude ? Number(body.latitude) : undefined,
    longitude: body.longitude ? Number(body.longitude) : undefined,
  };
}

export function createClimateOccurrenceRouter({ requireAdminAuth, requireIntId, createIncidentFromOccurrence }) {
  const router = express.Router();

  router.post("/climate-occurrences", photoUpload.array("photos", 5), async (request, response, next) => {
    try {
      const occurrence = await climateOccurrenceService.create(parseMultipartBody(request.body), request.files || []);

      // Todo envio do app abre chamado. Uma falha aqui nao pode fazer o cidadao
      // perder a ocorrencia, que ja esta gravada com fotos e protocolo.
      if (createIncidentFromOccurrence) {
        await createIncidentFromOccurrence(occurrence, "app").catch((error) => {
          console.error("Falha ao abrir chamado da ocorrencia:", error.message);
        });
      }

      response.status(201).json({
        id: occurrence.id,
        protocolNumber: occurrence.protocolNumber,
        status: occurrence.status,
        message: "Ocorrencia enviada com sucesso. A equipe responsavel fara a triagem das informacoes.",
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/climate-occurrences", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.list(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/climate-occurrences/map", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.getMap(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/climate-occurrences/public-map", async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.getPublicMap(request.query));
    } catch (error) {
      next(error);
    }
  });

  router.get("/climate-occurrences/stats", requireAdminAuth, async (_request, response, next) => {
    try {
      response.json(await climateOccurrenceService.getStats());
    } catch (error) {
      next(error);
    }
  });

  router.get("/climate-occurrences/:id", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      const occurrence = await climateOccurrenceService.getById(request.params.id, { includePrivate: true });
      if (!occurrence) {
        response.status(404).json({ error: "Ocorrencia nao encontrada." });
        return;
      }
      response.json({
        ...occurrence,
        statusHistory: await climateOccurrenceService.getStatusHistory(request.params.id),
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/climate-occurrences/:id/status", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      const occurrence = await climateOccurrenceService.updateStatus(request.params.id, {
        status: request.body.status,
        note: request.body.note,
        changedBy: request.admin.username,
      });
      response.json(occurrence);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/climate-occurrences/:id/classification", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.updateClassification(request.params.id, request.body, request.admin.username));
    } catch (error) {
      next(error);
    }
  });

  router.post("/climate-occurrences/:id/approve", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.approve(request.params.id, request.body, request.admin.username));
    } catch (error) {
      next(error);
    }
  });

  router.post("/climate-occurrences/:id/reject", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.reject(request.params.id, {
        reason: request.body.reason,
        changedBy: request.admin.username,
      }));
    } catch (error) {
      next(error);
    }
  });

  router.post("/climate-occurrences/:id/photos", requireIntId, requireAdminAuth, photoUpload.array("photos", 5), async (request, response, next) => {
    try {
      await climateOccurrenceService.addPhotos(request.params.id, request.files || []);
      response.status(201).json(await climateOccurrenceService.getById(request.params.id, { includePrivate: true }));
    } catch (error) {
      next(error);
    }
  });

  router.post("/climate-occurrences/:id/mark-duplicate", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.markDuplicate(request.params.id, request.body.duplicateOfId, request.admin.username));
    } catch (error) {
      next(error);
    }
  });

  router.post("/climate-occurrences/:id/resolve", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.resolve(request.params.id, {
        note: request.body.note,
        changedBy: request.admin.username,
      }));
    } catch (error) {
      next(error);
    }
  });

  router.post("/climate-occurrences/:id/reclassify", requireIntId, requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await climateOccurrenceService.reclassify(request.params.id, request.admin.username));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
