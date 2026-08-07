import bcrypt from "bcryptjs";
import { parseCookie } from "cookie";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import jwt from "jsonwebtoken";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, run } from "./db.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const secretFile = join(__dirname, "..", "data", "jwt-secret.txt");
const SESSION_COOKIE = "defesa_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function loadOrCreateJwtSecret() {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }

  if (existsSync(secretFile)) {
    return readFileSync(secretFile, "utf8").trim();
  }

  mkdirSync(dirname(secretFile), { recursive: true });
  const secret = randomBytes(48).toString("hex");
  writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
}

const jwtSecret = loadOrCreateJwtSecret();

export const USER_ROLES = ["admin", "agente"];

// CPF com digitos verificadores conferidos. Sequencias repetidas ("11111111111")
// passam na aritmetica, entao sao barradas a parte.
export function normalizeCpf(value) {
  return String(value || "").replace(/\D/g, "");
}

export function isValidCpf(value) {
  const cpf = normalizeCpf(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }

  for (const [length, position] of [[9, 10], [10, 11]]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(cpf[index]) * (position - index);
    }
    const remainder = (sum * 10) % 11;
    const digit = remainder === 10 ? 0 : remainder;
    if (digit !== Number(cpf[length])) {
      return false;
    }
  }

  return true;
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
}

export function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    name: row.name || row.username,
    cpf: row.cpf || "",
    email: row.email || "",
    role: row.role || "agente",
    isActive: row.is_active !== 0,
    createdAt: row.created_at,
  };
}

export async function initializeAuth() {
  await run(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // A tabela nasceu so para o admin do .env. Agentes trouxeram nome, CPF,
  // e-mail e papel — colunas adicionadas sem recriar a tabela existente.
  await run("ALTER TABLE admins ADD COLUMN name TEXT").catch(() => {});
  await run("ALTER TABLE admins ADD COLUMN cpf TEXT").catch(() => {});
  await run("ALTER TABLE admins ADD COLUMN email TEXT").catch(() => {});
  await run("ALTER TABLE admins ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1").catch(() => {});

  // Sem DEFAULT de propósito: se a coluna acabou de ser criada, todo mundo que
  // ja estava na tabela e administrador. Um DEFAULT 'agente' rebaixaria o admin
  // do .env e o trancaria fora da propria gestao de usuarios.
  const roleColumnCreated = await run("ALTER TABLE admins ADD COLUMN role TEXT").then(
    () => true,
    () => false
  );
  if (roleColumnCreated) {
    await run("UPDATE admins SET role = 'admin' WHERE role IS NULL");
  }

  await run("CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_cpf ON admins(cpf) WHERE cpf IS NOT NULL").catch(() => {});
  await run("CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_email ON admins(email) WHERE email IS NOT NULL").catch(() => {});

  const count = await get("SELECT COUNT(*) as total FROM admins");
  if (count.total > 0) {
    return;
  }

  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);

  await run("INSERT INTO admins (username, password_hash, name, role) VALUES (?, ?, ?, 'admin')", [
    username,
    passwordHash,
    "Administrador",
  ]);

  if (!process.env.ADMIN_PASSWORD) {
    console.log("=== Credencial inicial do painel /admin (guarde e troque em seguida) ===");
    console.log(`Usuario: ${username}`);
    console.log(`Senha: ${password}`);
    console.log("========================================================================");
  }
}

// O admin do .env entra pelo username; agentes nao tem username, entram pelo
// e-mail. Um unico formulario de login atende os dois.
export async function verifyAdminCredentials(login, password) {
  const identifier = String(login || "").trim();
  const admin = await get(
    "SELECT * FROM admins WHERE username = ? OR LOWER(email) = LOWER(?)",
    [identifier, identifier]
  );
  if (!admin || admin.is_active === 0) {
    return null;
  }

  const valid = await bcrypt.compare(password, admin.password_hash);
  return valid ? { id: admin.id, username: admin.username, role: admin.role || "agente" } : null;
}

export async function getUserById(id) {
  return mapUser(await get("SELECT * FROM admins WHERE id = ?", [id]));
}

export async function listUsers() {
  const rows = await all("SELECT * FROM admins ORDER BY role = 'admin' DESC, name COLLATE NOCASE");
  return rows.map(mapUser);
}

export async function createUser({ name, cpf, email, password, role = "agente" }) {
  const passwordHash = await bcrypt.hash(password, 12);
  // username preenchido com o e-mail: a coluna e NOT NULL UNIQUE desde a
  // primeira versao e o login ja aceita os dois campos.
  const result = await run(
    `INSERT INTO admins (username, password_hash, name, cpf, email, role, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [String(email).trim().toLowerCase(), passwordHash, name, normalizeCpf(cpf), String(email).trim().toLowerCase(), role]
  );
  return getUserById(result.id);
}

export async function updateUser(id, { name, cpf, email, isActive }) {
  const current = await get("SELECT * FROM admins WHERE id = ?", [id]);
  if (!current) return null;

  // NULL, nunca "": o indice unico ignora NULL, mas trataria duas strings
  // vazias como duplicata e travaria o segundo usuario sem CPF.
  const nextEmail = email === undefined ? current.email : String(email).trim().toLowerCase() || null;
  await run(
    `UPDATE admins SET name = ?, cpf = ?, email = ?, username = ?, is_active = ? WHERE id = ?`,
    [
      name === undefined ? current.name : name,
      cpf === undefined ? current.cpf : normalizeCpf(cpf) || null,
      nextEmail,
      // O admin do .env mantem o username original; agentes acompanham o e-mail.
      current.role === "admin" ? current.username : nextEmail || current.username,
      isActive === undefined ? current.is_active : isActive ? 1 : 0,
      id,
    ]
  );
  return getUserById(id);
}

export async function countActiveAdmins() {
  const row = await get("SELECT COUNT(*) as total FROM admins WHERE role = 'admin' AND is_active = 1");
  return row.total;
}

export async function findConflict({ cpf, email, exceptId = 0 }) {
  return get(
    `SELECT id, cpf, email FROM admins
     WHERE id != ? AND (cpf = ? OR LOWER(email) = LOWER(?))`,
    [exceptId, normalizeCpf(cpf), String(email || "").trim()]
  );
}

// Papel lido do banco a cada chamada: rebaixar ou desativar alguem passa a
// valer na hora, sem esperar a sessao de 8h expirar.
export async function requireAdminRole(request, response, next) {
  try {
    const user = await getUserById(request.admin.id);
    if (!user || !user.isActive) {
      response.status(401).json({ error: "Sessao invalida ou usuario desativado." });
      return;
    }
    if (user.role !== "admin") {
      response.status(403).json({ error: "Apenas administradores podem gerenciar usuarios." });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}

export async function updateAdminPassword(adminId, newPassword) {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await run("UPDATE admins SET password_hash = ? WHERE id = ?", [passwordHash, adminId]);
}

export function signSessionToken(admin) {
  return jwt.sign({ sub: admin.id, username: admin.username }, jwtSecret, {
    expiresIn: SESSION_TTL_SECONDS,
  });
}

export function verifySessionToken(token) {
  try {
    return jwt.verify(token, jwtSecret);
  } catch {
    return null;
  }
}

export function setSessionCookie(response, token) {
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: "/",
  });
}

export function clearSessionCookie(response) {
  response.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function getSessionFromCookieHeader(cookieHeader) {
  if (!cookieHeader) {
    return null;
  }

  const cookies = parseCookie(cookieHeader);
  const token = cookies[SESSION_COOKIE];
  if (!token) {
    return null;
  }

  return verifySessionToken(token);
}

export function requireAdminAuth(request, response, next) {
  const session = getSessionFromCookieHeader(request.headers.cookie);
  if (!session) {
    response.status(401).json({ error: "Sessao invalida ou expirada." });
    return;
  }

  request.admin = { id: session.sub, username: session.username };
  next();
}
