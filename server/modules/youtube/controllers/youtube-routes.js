import { Router } from "express";
import { youtubeLiveSearchService } from "../services/youtube-live-search-service.js";

export function createYouTubeRouter({ requireAdminAuth }) {
  const router = Router();

  router.get("/cameras/live", requireAdminAuth, async (_request, response, next) => {
    try {
      response.json(await youtubeLiveSearchService.listCurrentLiveCards());
    } catch (error) {
      next(error);
    }
  });

  router.post("/cameras/live", requireAdminAuth, async (request, response, next) => {
    try {
      response.status(201).json(await youtubeLiveSearchService.addMonitoredVideo(
        request.body?.youtubeUrl || request.body?.videoId || "",
        request.body || {}
      ));
    } catch (error) {
      next(error);
    }
  });

  router.delete("/cameras/live/:videoId", requireAdminAuth, async (request, response, next) => {
    try {
      response.json(await youtubeLiveSearchService.hideLive(request.params.videoId));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
