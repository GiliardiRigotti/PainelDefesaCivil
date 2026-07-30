import sqlite3 from "sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "..", "data");
mkdirSync(dataDir, { recursive: true });

sqlite3.verbose();

export const db = new sqlite3.Database(join(dataDir, "painel-alerta.sqlite"));

export function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }

      resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

export function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows);
    });
  });
}

export function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(row);
    });
  });
}

export async function initializeDatabase() {
  await run(`
    CREATE TABLE IF NOT EXISTS incidents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      citizen_name TEXT NOT NULL,
      phone TEXT,
      address TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      neighborhood TEXT,
      source TEXT NOT NULL DEFAULT 'BC Digital',
      status TEXT NOT NULL DEFAULT 'triage',
      priority TEXT NOT NULL DEFAULT 'alta',
      emergency_type TEXT DEFAULT 'Aguardando triagem',
      assigned_team TEXT DEFAULT 'Defesa Civil',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL,
      sender TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (incident_id) REFERENCES incidents(id)
    )
  `);

  await run("ALTER TABLE messages ADD COLUMN image_url TEXT").catch(() => {});
  await run("ALTER TABLE messages ADD COLUMN latitude REAL").catch(() => {});
  await run("ALTER TABLE messages ADD COLUMN longitude REAL").catch(() => {});

  await run(`
    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'moderado',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS integration_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      provider TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      base_url TEXT,
      is_official INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      update_frequency_minutes INTEGER,
      last_success_at TEXT,
      last_error_at TEXT,
      last_error_message TEXT,
      status TEXT NOT NULL DEFAULT 'pending_configuration',
      notes TEXT DEFAULT '',
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS external_stations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      source_station_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      altitude REAL,
      city TEXT,
      state TEXT,
      country TEXT DEFAULT 'BR',
      metadata TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source_id, source_station_id),
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS environmental_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      station_id INTEGER,
      observation_type TEXT NOT NULL,
      value REAL NOT NULL,
      unit TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      neighborhood_id TEXT,
      observed_at TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      quality_flag TEXT DEFAULT 'normal',
      raw_payload TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source_id, station_id, observation_type, observed_at),
      FOREIGN KEY (source_id) REFERENCES integration_sources(id),
      FOREIGN KEY (station_id) REFERENCES external_stations(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS weather_forecasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      forecast_type TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      city TEXT,
      state TEXT,
      reference_date TEXT,
      forecast_date TEXT NOT NULL,
      forecast_hour TEXT,
      condition TEXT,
      min_temperature REAL,
      max_temperature REAL,
      temperature REAL,
      rain_probability REAL,
      rain_amount REAL,
      wind_speed REAL,
      wind_gust REAL,
      humidity REAL,
      pressure REAL,
      uv_index REAL,
      raw_payload TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source_id, forecast_type, city, forecast_date, forecast_hour),
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS official_warnings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      external_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT,
      level TEXT,
      severity TEXT,
      area_description TEXT,
      geometry TEXT,
      starts_at TEXT,
      ends_at TEXT,
      instructions TEXT,
      original_url TEXT,
      raw_payload TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source_id, external_id),
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS tide_forecasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      station_name TEXT,
      latitude REAL,
      longitude REAL,
      forecast_date TEXT NOT NULL,
      forecast_time TEXT,
      height_meters REAL,
      tide_type TEXT,
      raw_payload TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS disaster_history_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      city TEXT,
      state TEXT,
      ibge_code TEXT,
      disaster_type TEXT,
      cobrade_code TEXT,
      event_date TEXT,
      recognition_date TEXT,
      human_damages TEXT,
      material_damages TEXT,
      public_losses TEXT,
      private_losses TEXT,
      description TEXT,
      raw_payload TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS land_use_layers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      year INTEGER,
      class_name TEXT,
      class_code TEXT,
      geometry TEXT,
      area_sqm REAL,
      city_code TEXT,
      metadata TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS data_import_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER,
      provider TEXT NOT NULL,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      started_at TEXT,
      finished_at TEXT,
      records_processed INTEGER DEFAULT 0,
      records_created INTEGER DEFAULT 0,
      records_updated INTEGER DEFAULT 0,
      records_failed INTEGER DEFAULT 0,
      error_message TEXT,
      metadata TEXT,
      FOREIGN KEY (source_id) REFERENCES integration_sources(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS occurrence_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS occurrence_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT,
      subtype TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS responsible_agencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_external INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS keyword_weights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term TEXT NOT NULL,
      category TEXT NOT NULL,
      occurrence TEXT NOT NULL,
      risk TEXT NOT NULL,
      weight INTEGER NOT NULL,
      primary_agency TEXT,
      support_agencies TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(term, category, occurrence)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS incident_classifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL UNIQUE,
      input_text TEXT NOT NULL,
      suggested_payload TEXT NOT NULL,
      final_payload TEXT,
      status TEXT NOT NULL DEFAULT 'suggested',
      corrected_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (incident_id) REFERENCES incidents(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS incident_classification_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL,
      classification_id INTEGER,
      action TEXT NOT NULL,
      previous_payload TEXT,
      next_payload TEXT,
      changed_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (incident_id) REFERENCES incidents(id),
      FOREIGN KEY (classification_id) REFERENCES incident_classifications(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS climate_occurrences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      protocol_number TEXT NOT NULL UNIQUE,
      source_channel TEXT NOT NULL DEFAULT 'citizen_app',
      citizen_id TEXT,
      citizen_name TEXT,
      citizen_phone TEXT,
      citizen_email TEXT,
      is_anonymous_publicly INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      citizen_selected_type TEXT,
      auto_category TEXT,
      auto_occurrence_type TEXT,
      final_category TEXT,
      final_occurrence_type TEXT,
      risk_level TEXT,
      perceived_urgency TEXT,
      responsible_agency TEXT,
      support_agencies TEXT,
      status TEXT NOT NULL DEFAULT 'Aguardando triagem',
      address TEXT,
      neighborhood TEXT,
      reference_point TEXT,
      latitude REAL,
      longitude REAL,
      photos TEXT,
      attachments TEXT,
      keywords_detected TEXT,
      classification_score INTEGER DEFAULT 0,
      classification_justification TEXT,
      is_emergency INTEGER NOT NULL DEFAULT 0,
      is_duplicate INTEGER NOT NULL DEFAULT 0,
      duplicate_of_id INTEGER,
      assigned_to TEXT,
      internal_notes TEXT,
      public_notes TEXT,
      rejection_reason TEXT,
      affected_radius_m INTEGER,
      approved_by TEXT,
      approved_at TEXT,
      updated_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at TEXT,
      FOREIGN KEY (duplicate_of_id) REFERENCES climate_occurrences(id)
    )
  `);

  await run("ALTER TABLE climate_occurrences ADD COLUMN rejection_reason TEXT").catch(() => {});
  await run("ALTER TABLE climate_occurrences ADD COLUMN affected_radius_m INTEGER").catch(() => {});
  await run("ALTER TABLE climate_occurrences ADD COLUMN approved_by TEXT").catch(() => {});
  await run("ALTER TABLE climate_occurrences ADD COLUMN approved_at TEXT").catch(() => {});
  await run("ALTER TABLE climate_occurrences ADD COLUMN updated_by TEXT").catch(() => {});

  // Normaliza risk_level para a forma oficial ("Baixo", "Medio", "Alto", "Critico").
  // Gravacoes em caixa mista dividiam o GROUP BY das estatisticas em dois baldes
  // e quebravam o casamento do <select> de risco na triagem do mapa. Idempotente.
  for (const level of ["Baixo", "Medio", "Alto", "Critico"]) {
    await run(
      "UPDATE climate_occurrences SET risk_level = ? WHERE LOWER(risk_level) = LOWER(?) AND risk_level <> ?",
      [level, level, level]
    ).catch(() => {});
  }

  await run(`
    CREATE TABLE IF NOT EXISTS youtube_live_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL UNIQUE,
      youtube_url TEXT NOT NULL,
      embed_url TEXT NOT NULL,
      title TEXT,
      description TEXT,
      channel_id TEXT,
      channel_title TEXT,
      thumbnail_url TEXT,
      published_at TEXT,
      query_used TEXT,
      status TEXT NOT NULL DEFAULT 'encontrado',
      is_approved INTEGER NOT NULL DEFAULT 0,
      is_embeddable INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 0,
      last_checked_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS live_cameras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      youtube_live_video_id INTEGER NOT NULL UNIQUE,
      video_id TEXT NOT NULL UNIQUE,
      operational_name TEXT,
      camera_type TEXT NOT NULL DEFAULT 'outro',
      latitude REAL,
      longitude REAL,
      priority TEXT NOT NULL DEFAULT 'baixa',
      institutional_description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (youtube_live_video_id) REFERENCES youtube_live_videos(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS youtube_monitored_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id TEXT NOT NULL UNIQUE,
      source_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS climate_occurrence_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurrence_id INTEGER NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by TEXT,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (occurrence_id) REFERENCES climate_occurrences(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS climate_occurrence_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      occurrence_id INTEGER NOT NULL,
      file_url TEXT NOT NULL,
      thumbnail_url TEXT,
      original_filename TEXT,
      mime_type TEXT,
      size INTEGER,
      uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (occurrence_id) REFERENCES climate_occurrences(id)
    )
  `);

  await run("CREATE INDEX IF NOT EXISTS idx_environmental_observations_type_time ON environmental_observations(observation_type, observed_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_weather_forecasts_city_date ON weather_forecasts(city, forecast_date)");
  await run("CREATE INDEX IF NOT EXISTS idx_official_warnings_status_dates ON official_warnings(status, starts_at, ends_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_data_import_jobs_provider_started ON data_import_jobs(provider, started_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_incident_classification_history_incident ON incident_classification_history(incident_id, created_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_climate_occurrences_status_created ON climate_occurrences(status, created_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_climate_occurrences_risk ON climate_occurrences(risk_level)");
  await run("CREATE INDEX IF NOT EXISTS idx_climate_occurrences_location ON climate_occurrences(latitude, longitude)");
  await run("CREATE INDEX IF NOT EXISTS idx_youtube_live_videos_status ON youtube_live_videos(status, updated_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_live_cameras_active_location ON live_cameras(is_active, latitude, longitude)");
  await run("CREATE INDEX IF NOT EXISTS idx_youtube_monitored_videos_active ON youtube_monitored_videos(is_active, updated_at)");

  const count = await get("SELECT COUNT(*) as total FROM incidents");
  if (count.total > 0) {
    return;
  }

  const first = await run(
    `INSERT INTO incidents
      (citizen_name, phone, address, latitude, longitude, neighborhood, status, priority, emergency_type, assigned_team, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "Marina dos Santos",
      "(47) 99928-0412",
      "Rua 1500, 342 - Centro, Balneario Camboriu",
      -26.9906,
      -48.6354,
      "Centro",
      "triage",
      "critica",
      "Possivel alagamento",
      "Defesa Civil",
      "Acionamento feito pelo botao de panico do app BC Digital."
    ]
  );

  const second = await run(
    `INSERT INTO incidents
      (citizen_name, phone, address, latitude, longitude, neighborhood, status, priority, emergency_type, assigned_team, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "Rafael Oliveira",
      "(47) 98810-7721",
      "Avenida Atlantica, 1888 - Barra Sul, Balneario Camboriu",
      -27.0012,
      -48.6159,
      "Barra Sul",
      "open",
      "alta",
      "Queda de arvore",
      "Equipe de Seguranca",
      "Risco de obstrucao de via durante temporal."
    ]
  );

  await run(
    "INSERT INTO messages (incident_id, sender, text) VALUES (?, ?, ?)",
    [first.id, "cidadao", "Apertei o botao de panico. A agua esta entrando na minha casa."]
  );
  await run(
    "INSERT INTO messages (incident_id, sender, text) VALUES (?, ?, ?)",
    [first.id, "operador", "Defesa Civil na escuta. Voce esta em local seguro agora?"]
  );
  await run(
    "INSERT INTO messages (incident_id, sender, text) VALUES (?, ?, ?)",
    [second.id, "cidadao", "Uma arvore caiu perto da avenida e tem fios no chao."]
  );
}
