import assert from "node:assert/strict";
import test from "node:test";
import { initializeDatabase, run } from "../server/db.js";
import {
  YouTubeLiveSearchService,
  parseVideoId
} from "../server/modules/youtube/services/youtube-live-search-service.js";

test("extrai videoId de link do YouTube", () => {
  assert.equal(parseVideoId("https://www.youtube.com/watch?v=_c0WfSyrz_Q"), "_c0WfSyrz_Q");
  assert.equal(parseVideoId("https://youtu.be/nKz6ARQsp-w"), "nKz6ARQsp-w");
  assert.equal(parseVideoId("02znXfHP3Lg"), "02znXfHP3Lg");
});

test("cadastra e oculta video ao vivo pelo painel sem API key", async () => {
  await initializeDatabase();
  await run("DELETE FROM youtube_monitored_videos WHERE video_id = ?", ["manual-live-test"]);
  await run("DELETE FROM youtube_live_videos WHERE video_id = ?", ["manual-live-test"]);

  const service = new YouTubeLiveSearchService({ fetcher: null });
  await service.addMonitoredVideo("https://www.youtube.com/watch?v=manual-live-test", {
    title: "Camera teste ao vivo"
  });

  const cards = await service.listCurrentLiveCards();
  const card = cards.find((item) => item.videoId === "manual-live-test");
  assert.equal(card.title, "Camera teste ao vivo");
  assert.equal(card.isActive, true);

  await service.hideLive("manual-live-test");
  const afterHide = await service.listCurrentLiveCards();
  assert.equal(afterHide.some((item) => item.videoId === "manual-live-test"), false);

  await run("DELETE FROM youtube_monitored_videos WHERE video_id = ?", ["manual-live-test"]);
  await run("DELETE FROM youtube_live_videos WHERE video_id = ?", ["manual-live-test"]);
});
