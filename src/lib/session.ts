import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { dataMode, getUser } from "@/lib/data";
import { safeEqual } from "@/lib/password";
import { can, type Section } from "@/lib/permissions";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import type { AppUser } from "@/types";

// ---------------------------------------------------------------------------
// Sesión: cookie firmada "idUsuario.vence.sello.firma". Sin la llave del servidor no
// se puede fabricar una sesión de otro usuario. El sello depende de la contraseña, el
// rol y la verificación en dos pasos: si algo de eso cambia, las sesiones abiertas
// (por ejemplo en un celular perdido) dejan de servir.
// ---------------------------------------------------------------------------

const SESSION_HOURS = 12;

/**
 * Se exige usuario y contraseña. Con datos reales SIEMPRE, aunque falte ADMIN_PASSWORD:
 * una variable olvidada debe dejar la puerta cerrada, nunca abierta.
 */
export function passwordLoginEnabled(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD) || dataMode() === "sheets";
}

/** Llave del servidor para firmar sesiones y cifrar la verificación en dos pasos. */
export function serverSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.ADMIN_PASSWORD) return `dieselpro:${process.env.ADMIN_PASSWORD}`;
  if (passwordLoginEnabled()) throw new Error("Falta SESSION_SECRET en el servidor");
  return "dieselpro-solo-local";
}

function sign(payload: string): string {
  return createHmac("sha256", serverSecret()).update(payload).digest("base64url");
}

type SessionUser = Pick<AppUser, "id" | "role" | "passwordHash" | "totpSecret">;

function stampOf(user: SessionUser): string {
  return sign(JSON.stringify(["sello", user.id, user.role, user.passwordHash ?? process.env.ADMIN_PASSWORD ?? "", user.totpSecret ?? ""])).slice(0, 22);
}

export function createSessionValue(user: SessionUser, now = Date.now()): string {
  const payload = `${user.id}.${now + SESSION_HOURS * 3_600_000}.${stampOf(user)}`;
  return `${payload}.${sign(payload)}`;
}

/** Devuelve el id del usuario si la sesión es auténtica y no ha vencido. */
export function readSessionValue(value: string | undefined, now = Date.now()): string | null {
  const parts = (value ?? "").split(".");
  if (parts.length !== 4) return null;
  const [userId, expires, stamp, signature] = parts;
  if (!safeEqual(signature, sign(`${userId}.${expires}.${stamp}`))) return null;
  return Number(expires) > now ? userId : null;
}

/** La sesión se abrió con la contraseña, el rol y el segundo paso que el usuario tiene hoy. */
export function sessionMatches(value: string, user: SessionUser): boolean {
  return safeEqual(value.split(".")[2] ?? "", stampOf(user));
}

export async function startSession(user: SessionUser) {
  (await cookies()).set(SESSION_COOKIE, createSessionValue(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endSession() {
  // Con el prefijo __Host- el navegador solo borra la cookie si se repiten sus atributos
  (await cookies()).set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
}

export async function currentUser() {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = readSessionValue(value);
  if (!id) return undefined;
  const user = await getUser(id);
  return user?.active && sessionMatches(value!, user) ? user : undefined;
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

/** Devuelve el usuario si tiene acceso a la sección, o null para mostrar "sin acceso". */
export async function userWithAccess(section: Section) {
  const user = await requireUser();
  return can(user.role, section) ? user : null;
}
