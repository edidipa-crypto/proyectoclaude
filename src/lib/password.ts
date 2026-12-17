import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { promisify } from "node:util";

// Contraseñas guardadas como "scrypt2$sal$hash": nunca se guarda la contraseña en sí.
// "scrypt$" es el formato anterior, menos costoso de atacar; se sigue aceptando y se
// reemplaza cuando la persona cambia su contraseña.

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number, options: ScryptOptions) => Promise<Buffer>;
const KEY_LENGTH = 32;
const SCHEMES: Record<string, ScryptOptions> = {
  scrypt: {},
  scrypt2: { N: 2 ** 16, r: 8, p: 2, maxmem: 128 * 1024 * 1024 },
};

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, SCHEMES.scrypt2);
  return `scrypt2$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

// Hash de nadie: se calcula igual cuando el usuario no existe, para que la demora de la
// respuesta no revele qué correos están registrados.
const NOBODY = `scrypt2$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(KEY_LENGTH).toString("base64url")}`;

export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [scheme, salt, hash] = (stored || NOBODY).split("$");
  const options = SCHEMES[scheme];
  if (!options || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await scryptAsync(password, Buffer.from(salt, "base64url"), KEY_LENGTH, options);
  return timingSafeEqual(actual, expected);
}

const normal = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const PREDICTABLE = ["dieselpro", "cocodiesel", "contrasena", "password", "123456", "qwerty", "abcdef", "111111", "000000"];

/** Motivo por el que una contraseña nueva es débil, o null si sirve. */
export function weakPassword(password: string, user: { name: string; email: string }): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Mínimo ${MIN_PASSWORD_LENGTH} caracteres. Una frase de tres o cuatro palabras sirve muy bien.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `Máximo ${MAX_PASSWORD_LENGTH} caracteres.`;
  if (new Set(password).size < 6) return "Repite demasiado los mismos caracteres.";
  const p = normal(password);
  const compact = p.replace(/[^a-z0-9]/g, "");
  if (PREDICTABLE.some((w) => compact.includes(w))) return "Es fácil de adivinar: no uses el nombre del taller ni secuencias como 123456.";
  const own = [...normal(user.name).split(/\s+/), normal(user.email).split("@")[0]].filter((w) => w.length >= 5);
  if (own.some((w) => p.includes(w))) return "No uses tu nombre ni tu correo dentro de la contraseña.";
  return null;
}

/** Compara dos textos en tiempo constante. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
