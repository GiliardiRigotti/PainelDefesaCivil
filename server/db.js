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
