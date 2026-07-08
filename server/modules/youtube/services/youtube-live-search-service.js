import { all, get, run } from "../../../db.js";

export function parseVideoId(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^[a-zA-Z0-9_-]{6,}$/.test(raw) && !raw.includes("http")) return raw;

  try {
    const url = new URL(raw);
    if (url.searchParams.get("v")) return url.searchParams.get("v");
    const parts = url.pathname.split("/").filter(Boolean);
    return parts.pop() || "";
  } catch {
    return raw;
  }
}

function mapManualLive(row) {
  if (!row) return null;
  const title = row.title || row.operational_name || "Camera ao vivo";
  return {
    id: row.id,
    videoId: row.video_id,
    youtubeUrl: row.source_url || `https://www.youtube.com/watch?v=${row.video_id}`,
    embedUrl: `https://www.youtube.com/embed/${row.video_id}`,
    title,
    description: row.institutional_description || "",
    channelTitle: row.channel_title || "YouTube",
    thumbnailUrl: row.thumbnail_url || "",
    status: row.is_active ? "ativo" : "oculto",
    isApproved: !!row.is_active,
    isEmbeddable: true,
    isPublic: true,
    isActive: !!row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function fetchOEmbedTitle(fetcher, youtubeUrl) {
  if (!fetcher || !youtubeUrl) return "";
  try {
    const url = new URL("https://www.youtube.com/oembed");
    url.searchParams.set("url", youtubeUrl);
    url.searchParams.set("format", "json");
    const response = await fetcher(url);
    if (!response.ok) return "";
    const data = await response.json().catch(() => ({}));
    return data.title || "";
  } catch {
    return "";
  }
}

export class YouTubeLiveSearchService {
  constructor({ fetcher = globalThis.fetch } = {}) {
    this.fetcher = fetcher;
  }

  async listCurrentLiveCards() {
    const rows = await all(
      `SELECT
        m.id,
        m.video_id,
        m.source_url,
        m.is_active,
        m.created_at,
        m.updated_at,
        y.title,
        y.channel_title,
        y.thumbnail_url,
        y.description as institutional_description
       FROM youtube_monitored_videos m
       LEFT JOIN youtube_live_videos y ON y.video_id = m.video_id
       WHERE m.is_active = 1
       ORDER BY m.updated_at DESC, m.id DESC`
    );
    return rows.map(mapManualLive);
  }

  async addMonitoredVideo(value, payload = {}) {
    const videoId = parseVideoId(value);
    if (!videoId) {
      throw new Error("Informe um link ou ID valido do YouTube.");
    }

    const youtubeUrl = String(value || "").startsWith("http")
      ? String(value).trim()
      : `https://www.youtube.com/watch?v=${videoId}`;
    const title = String(payload.title || "").trim()
      || await fetchOEmbedTitle(this.fetcher, youtubeUrl)
      || "Camera ao vivo";

    await run(
      `INSERT INTO youtube_monitored_videos (video_id, source_url, is_active)
       VALUES (?, ?, 1)
       ON CONFLICT(video_id) DO UPDATE SET
        source_url = excluded.source_url,
        is_active = 1,
        updated_at = CURRENT_TIMESTAMP`,
      [videoId, youtubeUrl]
    );

    await run(
      `INSERT INTO youtube_live_videos
        (video_id, youtube_url, embed_url, title, description, channel_title, query_used, status, is_approved, is_embeddable, is_public, last_checked_at)
       VALUES (?, ?, ?, ?, ?, 'YouTube', 'manual_panel', 'aprovado', 1, 1, 1, CURRENT_TIMESTAMP)
       ON CONFLICT(video_id) DO UPDATE SET
        youtube_url = excluded.youtube_url,
        embed_url = excluded.embed_url,
        title = excluded.title,
        query_used = 'manual_panel',
        status = 'aprovado',
        is_approved = 1,
        is_embeddable = 1,
        is_public = 1,
        last_checked_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP`,
      [videoId, youtubeUrl, `https://www.youtube.com/embed/${videoId}`, title, payload.description || ""]
    );

    return this.getByVideoId(videoId);
  }

  async hideLive(videoId) {
    const parsedVideoId = parseVideoId(videoId);
    await run(
      "UPDATE youtube_monitored_videos SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE video_id = ?",
      [parsedVideoId]
    );
    await run(
      "UPDATE youtube_live_videos SET status = 'rejeitado', is_approved = 0, updated_at = CURRENT_TIMESTAMP WHERE video_id = ?",
      [parsedVideoId]
    );
    return this.getByVideoId(parsedVideoId);
  }

  async getByVideoId(videoId) {
    const parsedVideoId = parseVideoId(videoId);
    const row = await get(
      `SELECT
        m.id,
        m.video_id,
        m.source_url,
        m.is_active,
        m.created_at,
        m.updated_at,
        y.title,
        y.channel_title,
        y.thumbnail_url,
        y.description as institutional_description
       FROM youtube_monitored_videos m
       LEFT JOIN youtube_live_videos y ON y.video_id = m.video_id
       WHERE m.video_id = ?`,
      [parsedVideoId]
    );
    return mapManualLive(row);
  }

  async listCameras() {
    return this.listCurrentLiveCards();
  }

  async list() {
    return this.listCurrentLiveCards();
  }

  async searchLives() {
    return { skipped: true, reason: "manual_panel_only", items: await this.listCurrentLiveCards() };
  }

  async getDetails(videoId) {
    return { exists: true, video: await this.getByVideoId(videoId) };
  }

  async approve(videoId) {
    return this.getByVideoId(videoId);
  }

  async reject(videoId) {
    return this.hideLive(videoId);
  }

  async updateCamera(id) {
    return this.getByVideoId(id);
  }

  async validateApprovedLives() {
    return [];
  }
}

export const youtubeLiveSearchService = new YouTubeLiveSearchService();
