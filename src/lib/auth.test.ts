import { randomBytes, scryptSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { hashPassword, verifyPassword, weakPassword } from "./password";
import { failedAttempts, type SecurityEvent } from "./security-log";
import { createSessionValue, passwordLoginEnabled, readSessionValue, serverSecret, sessionMatches } from "./session";
import { base32Encode, newTotpSecret, openSecret, sealSecret, totpCode, verifyTotp } from "./totp";

afterEach(() => vi.unstubAllEnvs());

describe("contraseñas", () => {
  it("guarda la contraseña cifrada y la reconoce", async () => {
    const stored = await hashPassword("CocoDiesel2026");
    expect(stored).not.toContain("CocoDiesel2026");
    expect(await verifyPassword("CocoDiesel2026", stored)).toBe(true);
    expect(await verifyPassword("cocodiesel2026", stored)).toBe(false);
  });

  it("sigue aceptando las contraseñas guardadas con el formato anterior", async () => {
    const salt = randomBytes(16);
    const old = `scrypt$${salt.toString("base64url")}$${scryptSync("clave-anterior", salt, 32).toString("base64url")}`;
    expect(await verifyPassword("clave-anterior", old)).toBe(true);
    expect(await verifyPassword("otra", old)).toBe(false);
  });

  it("cada vez cifra distinto la misma contraseña", async () => {
    expect(await hashPassword("igual12345")).not.toBe(await hashPassword("igual12345"));
  });

  it("rechaza usuarios sin contraseña asignada y celdas dañadas", async () => {
    for (const stored of [undefined, "", "scrypt2$$", "scrypt2$AAAA$", "otro$a$b", "constructor$a$b"]) expect(await verifyPassword("", stored)).toBe(false);
  });

  it("no deja escoger contraseñas débiles", () => {
    const user = { name: "Miller Mesa", email: "miller.mesa@example.com" };
    for (const bad of ["corta", "aaaaaaaaaaaaaa", "Coco-Diesel-2026", "Contraseña2026!", "soy-miller-del-taller"]) expect(weakPassword(bad, user), bad).not.toBeNull();
    expect(weakPassword("turbo azul camino lluvia", user)).toBeNull();
  });
});

describe("sesión firmada", () => {
  const now = Date.UTC(2026, 10, 12);
  const owner = { id: "u-dueno", role: "admin" as const, passwordHash: "scrypt2$a$b" };

  it("acepta la sesión que firmó el servidor", () => {
    expect(readSessionValue(createSessionValue(owner, now), now + 1000)).toBe("u-dueno");
  });

  it("rechaza una sesión modificada para hacerse pasar por otro usuario", () => {
    const [, expires, stamp, signature] = createSessionValue({ id: "u-tecnico2", role: "tecnico" }, now).split(".");
    expect(readSessionValue(`u-dueno.${expires}.${stamp}.${signature}`, now)).toBeNull();
    expect(readSessionValue(`u-tecnico2.${Number(expires) + 1}.${stamp}.${signature}`, now)).toBeNull();
    expect(readSessionValue("u-dueno", now)).toBeNull();
    expect(readSessionValue(undefined, now)).toBeNull();
  });

  it("vence a las 12 horas", () => {
    const value = createSessionValue(owner, now);
    expect(readSessionValue(value, now + 11 * 3_600_000)).toBe("u-dueno");
    expect(readSessionValue(value, now + 13 * 3_600_000)).toBeNull();
  });

  it("se cierra al cambiar la contraseña, el rol o los dos pasos", () => {
    const value = createSessionValue(owner, now);
    expect(sessionMatches(value, owner)).toBe(true);
    expect(sessionMatches(value, { ...owner, passwordHash: "scrypt2$c$d" })).toBe(false);
    expect(sessionMatches(value, { ...owner, role: "tecnico" })).toBe(false);
    expect(sessionMatches(value, { ...owner, totpSecret: "x" })).toBe(false);
  });

  it("con datos reales nunca deja entrar sin contraseña, aunque falten variables", () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    vi.stubEnv("SESSION_SECRET", "");
    expect(passwordLoginEnabled()).toBe(false); // maqueta con datos de prueba
    vi.stubEnv("GOOGLE_SHEETS_ID", "hoja");
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "a@b");
    vi.stubEnv("GOOGLE_PRIVATE_KEY", "llave");
    expect(passwordLoginEnabled()).toBe(true);
    expect(() => serverSecret()).toThrow("SESSION_SECRET");
  });
});

describe("verificación en dos pasos", () => {
  it("genera los códigos del estándar RFC 6238", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [2000000000, "279037"]] as const) expect(totpCode(secret, Math.floor(seconds / 30))).toBe(code);
  });

  it("acepta el código vigente con medio minuto de tolerancia y nada más", () => {
    const secret = newTotpSecret();
    const now = Date.UTC(2026, 11, 17, 12);
    const step = now / 30_000;
    expect(verifyTotp(secret, totpCode(secret, step), now)).toBe(step);
    expect(verifyTotp(secret, totpCode(secret, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(secret, totpCode(secret, step - 4), now)).toBeNull();
    expect(verifyTotp(secret, "abc", now)).toBeNull();
  });

  it("guarda la clave cifrada y atada a su dueño", () => {
    const sealed = sealSecret("GEZDGNBV", "u-dueno", "llave");
    expect(sealed).not.toContain("GEZDGNBV");
    expect(openSecret(sealed, "u-dueno", "llave")).toBe("GEZDGNBV");
    expect(openSecret(sealed, "u-otro", "llave")).toBeNull();
    expect(openSecret(sealed, "u-dueno", "otra")).toBeNull();
    expect(openSecret("basura", "u-dueno", "llave")).toBeNull();
  });
});

describe("freno de intentos", () => {
  const now = Date.UTC(2026, 11, 17, 12);
  const event = (type: SecurityEvent["type"], attempt: string, minutesAgo = 1): SecurityEvent => ({ at: new Date(now - minutesAgo * 60_000).toISOString(), type, user: "admin", ip: "1.1.1.1", detail: "", attempt });

  it("cuenta solo los intentos recientes que no terminaron bien", () => {
    const events = [event("intento", "a"), event("intento", "b"), event("ingreso", "b"), event("intento", "c", 20), event("salida", "")];
    expect(failedAttempts(events, now).map((e) => e.attempt)).toEqual(["a"]);
  });
});
