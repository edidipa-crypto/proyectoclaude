import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

import { safeEqual } from "@/lib/password";

// ---------------------------------------------------------------------------
// Verificación en dos pasos (TOTP, RFC 6238): los códigos de 6 dígitos que muestran
// Google Authenticator, Microsoft Authenticator y similares.
// ---------------------------------------------------------------------------

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

export function base32Encode(data: Buffer): string {
  let bits = "";
  for (const byte of data) bits += byte.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((b) => ALPHABET[parseInt(b.padEnd(5, "0"), 2)]).join("");
}

export function base32Decode(text: string): Buffer {
  let bits = "";
  for (const c of text.toUpperCase().replace(/[^A-Z2-7]/g, "")) bits += ALPHABET.indexOf(c).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export function newTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Acepta el código actual y el anterior o siguiente, por si el reloj del celular está corrido. */
export function verifyTotp(secret: string, code: string, now = Date.now()): number | null {
  const digits = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const step = Math.floor(now / 1000 / STEP_SECONDS);
  for (const s of [step, step - 1, step + 1]) if (safeEqual(totpCode(secret, s), digits)) return s;
  return null;
}

export function totpUri(secret: string, account: string): string {
  return `otpauth://totp/${encodeURIComponent(`DieselPro:${account}`)}?secret=${secret}&issuer=DieselPro`;
}

// La clave del segundo paso se guarda cifrada: quien vea la hoja no puede generar códigos.
// El id del usuario va atado al cifrado, así no sirve copiar la celda de otra persona.

function key(serverSecret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", serverSecret, "", "dieselpro-2fa", 32));
}

export function sealSecret(secret: string, userId: string, serverSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(serverSecret), iv).setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

/** Devuelve null si el texto fue alterado o se cifró con otra llave. */
export function openSecret(sealed: string, userId: string, serverSecret: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(serverSecret), raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(userId));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
