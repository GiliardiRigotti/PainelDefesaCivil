import { all } from "../../../db.js";
import { disasterHistoryService, landUseService, officialWarningService, observationService } from "./query-services.js";

export class RiskDataService {
  async getRainAccumulatedByNeighborhood(neighborhoodId, period = {}) {
    return observationService.rainAccumulated({
      neighborhoodId,
      startDate: period.startDate,
      endDate: period.endDate,
    });
  }

  async getActiveWarningsByNeighborhood(neighborhoodId) {
    const warnings = await officialWarningService.list({ onlyActive: true });
    return warnings.map((warning) => ({ ...warning, neighborhoodId: neighborhoodId || null }));
  }

  async getTideCondition(date) {
    const rows = await all(
      `SELECT * FROM tide_forecasts
       WHERE (? IS NULL OR forecast_date = ?)
       ORDER BY forecast_date ASC, forecast_time ASC
       LIMIT 24`,
      [date || null, date || null]
    );
    return rows;
  }

  async getWindRisk(location = {}) {
    const observations = await observationService.latest({
      observationType: "wind_gust",
      latitude: location.latitude,
      longitude: location.longitude,
      limit: 10,
    });
    const maxGust = Math.max(...observations.map((item) => Number(item.value || 0)), 0);
    return {
      maxGust,
      level: maxGust >= 70 ? "critico" : maxGust >= 50 ? "alto" : maxGust >= 35 ? "moderado" : "baixo",
      observations,
    };
  }

  async getHistoricalDisasters(cityCode) {
    return disasterHistoryService.list({ cityCode });
  }

  async getLandUseIndicators(neighborhoodId) {
    return landUseService.list({ neighborhoodId });
  }
}

export const riskDataService = new RiskDataService();

