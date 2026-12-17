// Aparte de session.ts porque el middleware también lo usa y no puede cargar node:crypto.
// En producción el prefijo "__Host-" obliga al navegador a aceptar la cookie solo por
// HTTPS y solo desde este dominio exacto.
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-dieselpro_session" : "dieselpro_session";
