"use client";

import { useState } from "react";

import { saveUser } from "@/app/actions";
import { Field, NativeSelect, SubmitButton, useServerForm } from "@/components/forms/field";
import { FormMessage } from "@/components/forms/form-message";
import { Input } from "@/components/ui/input";
import { ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/permissions";
import { fieldErrors, userSchema } from "@/lib/validation";
import type { Role } from "@/types";

export interface EditableUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  active: boolean;
}

/** Sin `user` crea una persona nueva. `isSelf`: nadie puede quitarse a sí mismo el rol ni desactivarse. */
export function UserForm({ user, isSelf = false }: { user?: EditableUser; isSelf?: boolean }) {
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [role, setRole] = useState<Role>(user?.role ?? "tecnico");
  const { state, pending, form } = useServerForm(saveUser, {}, (data) => {
    const parsed = userSchema.safeParse(Object.fromEntries(data));
    setClientErrors(parsed.success ? {} : fieldErrors(parsed.error));
    return parsed.success;
  });
  const errors = { ...state.errors, ...clientErrors };

  return (
    <form {...form} className="grid gap-4" noValidate>
      {Object.keys(errors).length === 0 && <FormMessage state={state} />}
      {user && <input type="hidden" name="userId" value={user.id} />}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field id="name" label="Nombre completo" error={errors.name}>
          <Input id="name" name="name" defaultValue={user?.name} autoComplete="off" />
        </Field>
        <Field id="email" label="Correo" error={errors.email} hint="Es su usuario para entrar. Sin correo no puede entrar.">
          <Input id="email" name="email" type="email" defaultValue={user?.email} autoComplete="off" />
        </Field>
        <Field id="phone" label="Teléfono (opcional)" error={errors.phone}>
          <Input id="phone" name="phone" inputMode="tel" defaultValue={user?.phone} placeholder="3001234567" autoComplete="off" />
        </Field>
        <Field id="role" label="Rol" error={errors.role} hint={ROLE_DESCRIPTION[role]}>
          <NativeSelect id="role" name={isSelf ? undefined : "role"} value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>
            {Object.entries(ROLE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="active" label="Estado" error={errors.active} hint="Una persona inactiva no puede entrar; su historial se conserva.">
          <NativeSelect id="active" name={isSelf ? undefined : "active"} defaultValue={user?.active === false ? "NO" : "SI"} disabled={isSelf}>
            <option value="SI">Activo</option>
            <option value="NO">Inactivo</option>
          </NativeSelect>
        </Field>
      </div>
      {isSelf && (
        <>
          <input type="hidden" name="role" value={user!.role} />
          <input type="hidden" name="active" value="SI" />
          <p className="text-xs text-muted-foreground">Tu propio rol y estado no se pueden cambiar aquí, para que el taller nunca se quede sin administrador.</p>
        </>
      )}
      <div className="flex justify-end">
        <SubmitButton pending={pending}>{user ? "Guardar cambios" : "Crear usuario"}</SubmitButton>
      </div>
    </form>
  );
}
