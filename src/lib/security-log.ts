import { randomUUID } from "node:crypto";
import { headers } from "next/headers";

import { sheetsConfig, sheetsRequest, type SheetsConfig } from "@/lib/sheets/client";

// ---------------------------------------------------------------------------
// Registro de seguridad (pestaña "Seguridad") y freno a quien prueba contraseñas.
// El freno se apoya en la hoja y no solo en la memoria porque en Vercel cada visita
// puede atenderla un servidor distinto.
// ---------------------------------------------------------------------------

const TAB = "Seguridad";
const HEADERS = ["fecha_hora", "evento", "usuario", "ip", "detalle", "intento"];

export type SecurityEventType =
  | "intento"
  | "ingreso"
  | "pide_codigo"
  | "salida"
  | "cambio_clave"
  | "clave_asignada"
  | "usuario_creado"
  | "usuario_editado"
  | "dos_pasos_activado"
  | "dos_pasos_desactivado"
  | "carga_datos"
  | "registro_creado"
  | "cambio_estado";

export interface SecurityEvent {
  at: string;
  type: SecurityEventType;
  user: string;
  ip: string;
  detail: string;
  attempt: string;
}

const WINDOW_MS = 15 * 60_000;
export const MAX_FAILURES_BY_IP = 8;
// Alto a propósito: con un límite bajo, un desconocido podría dejar al dueño sin entrar.
export const MAX_FAILURES_BY_USER = 50;

const state = globalThis as unknown as { __securityReady?: boolean; __securityMemory?: SecurityEvent[]; __blockedIps?: Map<string, number> };

async function ensureTab(config: SheetsConfig) {
  if (state.__securityReady) return;
  const meta = await sheetsRequest<{ sheets: { properties: { title: string } }[] }>(config, "?fields=sheets.properties.title");
  if (!meta.sheets.some((s) => s.properties.title === TAB)) {
    await sheetsRequest(config, ":batchUpdate", { method: "POST", body: { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] } });
    await append(config, HEADERS);
  }
  state.__securityReady = true;
}

function append(config: SheetsConfig, row: string[]) {
  return sheetsRequest(config, `/values/${encodeURIComponent(`'${TAB}'!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", body: { values: [row] } });
}

async function write(e: SecurityEvent) {
  const config = sheetsConfig();
  if (!config) {
    (state.__securityMemory ??= []).push(e);
    return;
  }
  await ensureTab(config);
  await append(config, [e.at, e.type, e.user.slice(0, 120), e.ip, e.detail.slice(0, 300), e.attempt]);
}

export async function readSecurityEvents(): Promise<SecurityEvent[]> {
  const config = sheetsConfig();
  if (!config) return state.__securityMemory ?? [];
  await ensureTab(config);
  const res = await sheetsRequest<{ valueRanges: { values?: unknown[][] }[] }>(config, `/values:batchGet?ranges=${encodeURIComponent(`'${TAB}'!A1:F`)}`);
  return (res.valueRanges[0]?.values ?? []).slice(1).map((r) => {
    const [at, type, user, ip, detail, attempt] = HEADERS.map((_, i) => String(r[i] ?? ""));
    return { at, type: type as SecurityEventType, user, ip, detail, attempt };
  });
}

/** Dirección de quien hace la petición. Vercel reescribe este encabezado, así que no se puede falsear. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim().slice(0, 60);
}

/** Deja constancia de una acción. Si el registro falla no se tumba la acción, que ya quedó hecha. */
export async function audit(type: SecurityEventType, user: string, detail = "", attempt = "") {
  try {
    await write({ at: new Date().toISOString(), type, user, ip: await clientIp(), detail, attempt });
  } catch (error) {
    console.error("No se pudo escribir el registro de seguridad", error);
  }
}

/** Intentos sin éxito recientes: los que no tienen otro evento con su mismo número de intento. */
export function failedAttempts(events: SecurityEvent[], now = Date.now(), windowMs = WINDOW_MS): SecurityEvent[] {
  const solved = new Set(events.filter((e) => e.type !== "intento" && e.attempt).map((e) => e.attempt));
  return events.filter((e) => e.type === "intento" && !solved.has(e.attempt) && Date.parse(e.at) > now - windowMs);
}

/**
 * Anota el intento ANTES de revisar la contraseña y luego cuenta. En ese orden, muchos
 * intentos simultáneos se ven entre sí y no se cuelan. Devuelve null si hay que frenarlo.
 */
export async function beginLoginAttempt(login: string): Promise<string | null> {
  const ip = await clientIp();
  const blocked = (state.__blockedIps ??= new Map());
  if ((blocked.get(ip) ?? 0) > Date.now()) return null; // sin gastar consultas a Google
  const id = randomUUID();
  const user = login.toLowerCase();
  await write({ at: new Date().toISOString(), type: "intento", user, ip, detail: "", attempt: id });
  const failures = failedAttempts(await readSecurityEvents()).filter((e) => e.attempt !== id);
  if (failures.filter((e) => e.ip === ip).length >= MAX_FAILURES_BY_IP) {
    if (blocked.size > 5000) blocked.clear();
    blocked.set(ip, Date.now() + WINDOW_MS);
    return null;
  }
  return failures.filter((e) => e.user === user).length >= MAX_FAILURES_BY_USER ? null : id;
}
