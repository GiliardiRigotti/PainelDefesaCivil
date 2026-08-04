import bcrypt from "bcryptjs";
import { parseCookie } from "cookie";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import jwt from "jsonwebtoken";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { get, run } from "./db.js";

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

export async function initializeAuth() {
  await run(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const count = await get("SELECT COUNT(*) as total FROM admins");
  if (count.total > 0) {
    return;
  }

  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);

  await run("INSERT INTO admins (username, password_hash) VALUES (?, ?)", [username, passwordHash]);

  if (!process.env.ADMIN_PASSWORD) {
    console.log("=== Credencial inicial do painel /admin (guarde e troque em seguida) ===");
    console.log(`Usuario: ${username}`);
    console.log(`Senha: ${password}`);
    console.log("========================================================================");
  }
}

export async function verifyAdminCredentials(username, password) {
  const admin = await get("SELECT * FROM admins WHERE username = ?", [username]);
  if (!admin) {
    return null;
  }

  const valid = await bcrypt.compare(password, admin.password_hash);
  return valid ? { id: admin.id, username: admin.username } : null;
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
    // Segue o protocolo real da requisicao (via X-Forwarded-Proto do proxy).
    // Fixar em NODE_ENV=production marcava o cookie como Secure mesmo servindo
    // HTTP, e o navegador descartava a sessao logo apos o login.
    secure: response.req.secure,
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
