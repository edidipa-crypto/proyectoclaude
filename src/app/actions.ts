"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import QRCode from "qrcode";
import { z } from "zod";

import {
  changeWorkOrderStatus,
  createClient,
  createUser,
  createVehicle,
  createWorkOrder,
  findUserByEmail,
  getClient,
  getClients,
  getImportSnapshot,
  getUser,
  getUsers,
  getVehicles,
  getWorkOrder,
  saveImported,
  updateUser,
} from "@/lib/data";
import { MAX_ROWS, planImport } from "@/lib/import";
import { hashPassword, MAX_PASSWORD_LENGTH, safeEqual, verifyPassword, weakPassword } from "@/lib/password";
import { can, HOME_BY_ROLE, NEXT_STATUSES, ROLE_LABEL, technicianCanMoveTo } from "@/lib/permissions";
import { audit, beginLoginAttempt } from "@/lib/security-log";
import { currentUser, endSession, passwordLoginEnabled, serverSecret, startSession } from "@/lib/session";
import { newTotpSecret, openSecret, sealSecret, totpUri, verifyTotp } from "@/lib/totp";
import { clientSchema, fieldErrors, newWorkOrderSchema, userSchema, vehicleSchema } from "@/lib/validation";
import type { AppUser, WorkOrderStatus } from "@/types";

const importSchema = z.object({
  kind: z.enum(["clients", "vehicles", "workOrders"]),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(MAX_ROWS),
  mapping: z.record(z.string(), z.number().int().min(-1)),
  options: z.object({ pricesIncludeVat: z.boolean() }),
  firstLine: z.number().int().min(1),
});

export interface ImportResult {
  ok: boolean;
  message: string;
  created?: { clients: number; vehicles: number; workOrders: number };
}

/** Vuelve a revisar en el servidor lo que el navegador mostró en la vista previa y lo guarda. */
export async function importData(input: unknown): Promise<ImportResult> {
  const user = await currentUser();
  if (!user || !can(user.role, "import")) return { ok: false, message: "No tienes permiso para cargar datos." };
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "El archivo enviado no tiene el formato esperado." };
  const { kind, rows, mapping, options, firstLine } = parsed.data;

  let sequence = 0;
  const stamp = Date.now().toString(36);
  const plan = planImport(kind, rows, mapping, await getImportSnapshot(), options, (p) => `${p}-${stamp}${(++sequence).toString(36)}`, firstLine);
  if (plan.warnings.some((w) => w.startsWith("Falta"))) return { ok: false, message: plan.warnings[0] };
  const created = { clients: plan.clients.length, vehicles: plan.vehicles.length, workOrders: plan.workOrders.length };
  if (created.clients + created.vehicles + created.workOrders === 0) return { ok: false, message: "No hay registros nuevos para guardar." };

  try {
    // Las OTs importadas quedan a nombre de quien hizo la carga en el historial
    for (const w of plan.workOrders) w.history = w.history.map((h) => ({ ...h, userId: user.id }));
    await saveImported(plan);
  } catch (error) {
    return { ok: false, message: saveError(error).message ?? "No se pudo guardar." };
  }
  await audit("carga_datos", user.name, `${created.clients} clientes, ${created.vehicles} vehículos, ${created.workOrders} trabajos`);
  revalidatePath("/", "layout");
  return { ok: true, message: "Datos cargados.", created };
}

/** Mensaje entendible cuando falla el guardado (por ejemplo, Google Sheets no responde). */
function saveError(error: unknown): FormState {
  console.error(error);
  // El detalle técnico queda solo en el registro del servidor: no se le muestra a nadie.
  return { message: "No se pudo guardar. Intenta de nuevo en un momento; si sigue fallando, revisa que tu Google Drive tenga espacio libre." };
}

export interface FormState {
  errors?: Record<string, string>;
  message?: string;
  /** El mensaje es de éxito, no de error */
  ok?: boolean;
}

const LOGIN_ERROR = "Usuario o contraseña incorrectos.";
const TOO_MANY = "Demasiados intentos fallidos. Espera 15 minutos y vuelve a intentar.";
const pause = () => new Promise((r) => setTimeout(r, 800)); // frena los intentos repetidos

/**
 * Contraseña correcta de esa persona. ADMIN_PASSWORD solo sirve para el primer ingreso del
 * administrador: en cuanto tiene su propia contraseña en la hoja, la del servidor ya no abre.
 * (Para recuperar el acceso: borrar su celda clave_cifrada en la pestaña Usuarios.)
 */
async function passwordMatches(user: AppUser | undefined, password: string): Promise<boolean> {
  if (password.length > MAX_PASSWORD_LENGTH) return false;
  const hashOk = await verifyPassword(password, user?.passwordHash);
  if (!user?.active) return false;
  if (user.passwordHash) return hashOk;
  const initial = process.env.ADMIN_PASSWORD;
  return Boolean(initial) && user.id === (await firstAdmin())?.id && safeEqual(password, initial!);
}

async function firstAdmin() {
  return (await getUsers()).find((u) => u.role === "admin" && u.active);
}

// Un código de 6 dígitos sirve una sola vez, aunque siga vigente unos segundos más
const usedCodes = new Map<string, number>();

function codeMatches(user: AppUser, code: string): boolean {
  const secret = openSecret(user.totpSecret!, user.id, serverSecret());
  const step = secret ? verifyTotp(secret, code) : null;
  if (step === null || step <= (usedCodes.get(user.id) ?? 0)) return false;
  usedCodes.set(user.id, step);
  return true;
}

export interface LoginState {
  message?: string;
  /** La contraseña es correcta y falta el código del celular */
  needsCode?: boolean;
}

/** Entrar con "admin" o el correo, la contraseña y, si la persona lo activó, el código del celular. */
export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const login = String(formData.get("login") ?? "").trim().slice(0, 200);
  const password = String(formData.get("password") ?? "");
  const code = String(formData.get("code") ?? "").trim();
  if (!login || !password) return { message: "Escribe tu usuario y tu contraseña." };

  let user: AppUser | undefined;
  let attempt: string | null;
  try {
    attempt = await beginLoginAttempt(login);
    if (!attempt) return { message: TOO_MANY };
    user = login.toLowerCase() === "admin" ? await firstAdmin() : await findUserByEmail(login);
    if (!(await passwordMatches(user, password)) || !user) {
      await pause();
      return { message: LOGIN_ERROR };
    }
    if (user.totpSecret) {
      if (!code) {
        await audit("pide_codigo", login.toLowerCase(), "", attempt);
        return { needsCode: true };
      }
      if (!codeMatches(user, code)) {
        await pause();
        return { needsCode: true, message: "Código incorrecto o ya usado. Escribe el que muestra la aplicación en este momento." };
      }
    }
    await audit("ingreso", login.toLowerCase(), user.name, attempt);
    await startSession(user);
  } catch (error) {
    console.error(error);
    return { message: "No se pudo entrar en este momento. Intenta de nuevo en un minuto." };
  }
  redirect(HOME_BY_ROLE[user.role]);
}

/** Solo en la maqueta con datos de prueba: elegir un rol sin contraseña. */
export async function signInDemo(formData: FormData) {
  if (passwordLoginEnabled()) redirect("/login");
  const user = await getUser(String(formData.get("userId")));
  if (!user || !user.active) redirect("/login");
  await startSession(user);
  redirect(HOME_BY_ROLE[user.role]);
}

export async function signOut() {
  const user = await currentUser();
  if (user) await audit("salida", user.name);
  await endSession();
  redirect("/login");
}

/** El administrador crea una persona o cambia sus datos y su rol. */
export async function saveUser(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await currentUser();
  if (!admin || !can(admin.role, "users")) return { message: "No tienes permiso para editar usuarios." };
  const parsed = userSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const { userId, ...data } = parsed.data;

  let createdId: string;
  try {
    const before = userId ? await getUser(userId) : undefined;
    if (userId && !before) return { message: "Esa persona ya no está en la hoja." };
    // Nadie se quita a sí mismo el rol ni se desactiva: siempre queda un administrador
    if (before?.id === admin.id) Object.assign(data, { role: before.role, active: before.active });
    const sameEmail = await findUserByEmail(data.email);
    if (sameEmail && sameEmail.id !== before?.id) return { errors: { email: `Ese correo ya es de ${sameEmail.name}.` } };

    if (before) {
      const changes = [
        before.name !== data.name && `nombre (antes ${before.name})`,
        before.email !== data.email && `correo: ${before.email || "sin correo"} → ${data.email || "sin correo"}`,
        before.phone !== data.phone && "teléfono",
        before.role !== data.role && `rol: ${ROLE_LABEL[before.role]} → ${ROLE_LABEL[data.role]}`,
        before.active !== data.active && (data.active ? "activado" : "desactivado"),
      ].filter(Boolean);
      if (changes.length === 0) return { ok: true, message: "No había cambios por guardar." };
      await updateUser(before.id, data);
      await audit("usuario_editado", admin.name, `${data.name}: ${changes.join(", ")}`);
      revalidatePath("/", "layout");
      return { ok: true, message: "Cambios guardados." };
    }
    createdId = (await createUser(data)).id;
    await audit("usuario_creado", admin.name, `${data.name}, ${ROLE_LABEL[data.role]}`);
  } catch (error) {
    return saveError(error);
  }
  revalidatePath("/users", "layout");
  redirect(`/users/${createdId}`);
}

/** El administrador asigna o cambia la contraseña de otra persona. */
export async function setPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await currentUser();
  if (!admin || !can(admin.role, "users")) return { message: "No tienes permiso para cambiar contraseñas." };
  const userId = String(formData.get("userId") ?? "");
  const password = String(formData.get("password") ?? "");
  const target = await getUser(userId);
  if (!target) return { message: "Elige la persona." };
  if (target.id === admin.id) return { errors: { userId: "La tuya se cambia en Mi seguridad (el escudo junto a tu nombre)." } };
  if (!target.email.trim()) return { errors: { userId: "Esa persona no tiene correo; escríbelo y guárdalo arriba: es su usuario para entrar." } };
  const weak = weakPassword(password, target);
  if (weak) return { errors: { password: weak } };
  try {
    await updateUser(userId, { passwordHash: await hashPassword(password) });
  } catch (error) {
    return saveError(error);
  }
  await audit("clave_asignada", admin.name, `A ${target.name}`);
  revalidatePath("/users", "layout");
  return { ok: true, message: `Listo: ${target.name} ya puede entrar con ${target.email} y esa contraseña. Si tenía la sesión abierta, se cerró.` };
}

/** Para quien perdió el celular: el administrador le quita la verificación en dos pasos y la persona la activa de nuevo. */
export async function resetTwoFactor(formData: FormData) {
  const admin = await currentUser();
  if (!admin || !can(admin.role, "users")) return;
  const target = await getUser(String(formData.get("userId") ?? ""));
  if (!target?.totpSecret || target.id === admin.id) return;
  await updateUser(target.id, { totpSecret: undefined });
  await audit("dos_pasos_desactivado", admin.name, `A ${target.name}`);
  revalidatePath("/users", "layout");
}

/** Vuelve a pedir la contraseña antes de un cambio delicado, con el mismo freno del ingreso. */
async function confirmIdentity(user: AppUser, password: string): Promise<{ attempt: string } | { error: FormState }> {
  if (!password) return { error: { errors: { current: "Escribe tu contraseña actual." } } };
  const attempt = await beginLoginAttempt(user.email || "admin");
  if (!attempt) return { error: { message: TOO_MANY } };
  if (await passwordMatches(user, password)) return { attempt };
  await pause();
  return { error: { errors: { current: "Esa no es tu contraseña actual." } } };
}

export async function changeMyPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!passwordLoginEnabled()) return { message: "En la maqueta de prueba no hay contraseñas." };
  const password = String(formData.get("password") ?? "");
  const weak = weakPassword(password, user);
  if (weak) return { errors: { password: weak } };
  if (password !== String(formData.get("repeat") ?? "")) return { errors: { repeat: "No es igual a la de arriba." } };
  try {
    const identity = await confirmIdentity(user, String(formData.get("current") ?? ""));
    if ("error" in identity) return identity.error;
    const updated = await updateUser(user.id, { passwordHash: await hashPassword(password) });
    await audit("cambio_clave", user.name, "", identity.attempt);
    await startSession(updated); // las demás sesiones abiertas quedan cerradas; esta sigue
  } catch (error) {
    return saveError(error);
  }
  return { ok: true, message: "Contraseña cambiada. Se cerró tu sesión en cualquier otro equipo o celular." };
}

export interface TwoFactorState extends FormState {
  /** Clave nueva aún sin confirmar: cifrada para volver al servidor, y legible para la aplicación del celular */
  setup?: { sealed: string; secret: string; qr: string };
}

/** Paso 1: confirma la contraseña y muestra el código QR. Todavía no activa nada. */
export async function startTwoFactor(_prev: TwoFactorState, formData: FormData): Promise<TwoFactorState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!passwordLoginEnabled()) return { message: "En la maqueta de prueba no hay contraseñas." };
  if (user.totpSecret) return { message: "Ya está activada." };
  try {
    const identity = await confirmIdentity(user, String(formData.get("current") ?? ""));
    if ("error" in identity) return identity.error;
    await audit("pide_codigo", user.name, "Empezó a activar la verificación en dos pasos", identity.attempt);
    const secret = newTotpSecret();
    const qr = await QRCode.toDataURL(totpUri(secret, user.email || "admin"), { margin: 1, width: 220 });
    return { setup: { sealed: sealSecret(secret, user.id, serverSecret()), secret, qr } };
  } catch (error) {
    return saveError(error);
  }
}

/** Paso 2: solo se activa si el celular ya genera el código correcto, para que nadie se quede por fuera. */
export async function confirmTwoFactor(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.totpSecret) return { message: "Ya está activada." };
  const sealed = String(formData.get("sealed") ?? "");
  const secret = openSecret(sealed, user.id, serverSecret());
  if (!secret) return { message: "La activación venció. Empieza de nuevo." };
  if (verifyTotp(secret, String(formData.get("code") ?? "")) === null) return { errors: { code: "Ese código no coincide. Escribe el que se ve en este momento." } };
  try {
    const updated = await updateUser(user.id, { totpSecret: sealed });
    await audit("dos_pasos_activado", user.name);
    await startSession(updated);
  } catch (error) {
    return saveError(error);
  }
  revalidatePath("/security");
  return { ok: true, message: "Verificación en dos pasos activada." };
}

export async function disableTwoFactor(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!user.totpSecret) return { message: "No está activada." };
  try {
    const identity = await confirmIdentity(user, String(formData.get("current") ?? ""));
    if ("error" in identity) return identity.error;
    if (!codeMatches(user, String(formData.get("code") ?? ""))) return { errors: { code: "Código incorrecto o ya usado." } };
    const updated = await updateUser(user.id, { totpSecret: undefined });
    await audit("dos_pasos_desactivado", user.name, "", identity.attempt);
    await startSession(updated);
  } catch (error) {
    return saveError(error);
  }
  revalidatePath("/security");
  return { ok: true, message: "Verificación en dos pasos desactivada." };
}

export async function saveClient(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user || !can(user.role, "clients") || user.role === "contabilidad") {
    return { message: "No tienes permiso para crear clientes." };
  }
  const parsed = clientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const duplicate = (await getClients()).find((c) => c.idNumber === d.idNumber);
  if (duplicate) return { errors: { idNumber: `Ya existe: ${duplicate.name}` } };
  let clientId: string;
  try {
    const client = await createClient({
      kind: d.kind,
      name: d.name,
      idType: d.idType,
      idNumber: d.idNumber,
      ...(d.idType === "NIT" ? { dv: Number(d.dv) } : {}),
      phone: d.phone,
      billingEmail: d.billingEmail,
      city: d.city,
      address: d.address ?? "",
      paymentTermDays: d.paymentTermDays,
      // Por defecto las empresas practican retención en la fuente; se ajusta con el contador.
      withholdings: { income: d.kind === "empresa", vat: false, ica: false },
    });
    clientId = client.id;
  } catch (error) {
    return saveError(error);
  }
  await audit("registro_creado", user.name, `Cliente ${d.name}`);
  revalidatePath("/clients");
  redirect(`/clients/${clientId}`);
}

export async function saveVehicle(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user || !can(user.role, "work-orders")) return { message: "No tienes permiso para registrar vehículos." };
  const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  if (!(await getClient(d.clientId))) return { message: "Cliente no encontrado." };
  const existing = (await getVehicles()).find((v) => v.plate === d.plate);
  if (existing) return { errors: { plate: `La placa ${d.plate} ya está registrada` } };
  const isMachine = d.type === "Maquinaria";
  try {
    await createVehicle({
      clientId: d.clientId,
      plate: d.plate,
      type: d.type,
      brand: d.brand,
      model: d.model,
      engine: d.engine,
      year: d.year,
      odometerKm: isMachine ? 0 : d.reading,
      ...(isMachine ? { hourMeter: d.reading } : {}),
    });
  } catch (error) {
    return saveError(error);
  }
  await audit("registro_creado", user.name, `Vehículo ${d.plate}`);
  revalidatePath(`/clients/${d.clientId}`);
  redirect(`/clients/${d.clientId}`);
}

export async function saveWorkOrder(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user || !can(user.role, "work-orders")) return { message: "No tienes permiso para abrir órdenes de trabajo." };
  const parsed = newWorkOrderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  let workOrderId: string;
  let workOrderCode: string;
  try {
    ({ id: workOrderId, code: workOrderCode } = await createWorkOrder(parsed.data, user.id));
  } catch (error) {
    return saveError(error);
  }
  await audit("registro_creado", user.name, workOrderCode);
  revalidatePath("/work-orders");
  redirect(`/work-orders/${workOrderId}`);
}

export async function advanceWorkOrder(formData: FormData) {
  const user = await currentUser();
  const wo = await getWorkOrder(String(formData.get("workOrderId")));
  const status = String(formData.get("status")) as WorkOrderStatus;
  if (!user || !wo || !NEXT_STATUSES[wo.status].includes(status)) return;

  const isOwnTechnician = user.role === "tecnico" && wo.technicianId === user.id;
  const allowed = can(user.role, "work-orders") || (isOwnTechnician && technicianCanMoveTo(status));
  if (!allowed) return;

  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || undefined;
  await changeWorkOrderStatus(wo.id, status, user.id, note);
  await audit("cambio_estado", user.name, `${wo.code} → ${status}`);
  revalidatePath("/", "layout");
}
