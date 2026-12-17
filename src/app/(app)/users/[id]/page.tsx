import Link from "next/link";
import { notFound } from "next/navigation";

import { resetTwoFactor } from "@/app/actions";
import { SetPasswordForm } from "@/components/auth/set-password-form";
import { BackLink } from "@/components/layout/back-link";
import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserForm } from "@/components/users/user-form";
import { getUser } from "@/lib/data";
import { ROLE_LABEL } from "@/lib/permissions";
import { userWithAccess } from "@/lib/session";

export const metadata = { title: "Editar usuario · DieselPro" };

export default async function UserPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const admin = await userWithAccess("users");
  if (!admin) return <NoAccess />;
  const person = await getUser(id);
  if (!person) notFound();
  const isSelf = person.id === admin.id;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <BackLink href="/users">Usuarios y roles</BackLink>
      <PageHeader title={person.name} description={`${ROLE_LABEL[person.role]} · ${person.active ? "Activo" : "Inactivo"}`} />
      <Card>
        <CardHeader>
          <CardTitle>Datos</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Solo los campos editables: las claves cifradas no salen del servidor */}
          <UserForm user={{ id: person.id, name: person.name, email: person.email, phone: person.phone, role: person.role, active: person.active }} isSelf={isSelf} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle>Contraseña</CardTitle>
          {person.passwordHash ? <Badge variant="success">Asignada</Badge> : <Badge variant="outline">Sin asignar</Badge>}
        </CardHeader>
        <CardContent>
          {isSelf ? (
            <p className="text-sm text-muted-foreground">
              La tuya y tu verificación en dos pasos se cambian en{" "}
              <Link href="/security" className="text-primary hover:underline">
                Mi seguridad
              </Link>
              .
            </p>
          ) : person.email ? (
            <SetPasswordForm userId={person.id} />
          ) : (
            <p className="text-sm text-muted-foreground">Primero escribe y guarda su correo: es el usuario con el que va a entrar.</p>
          )}
        </CardContent>
      </Card>
      {!isSelf && person.totpSecret && (
        <Card>
          <CardHeader>
            <CardTitle>Verificación en dos pasos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">La tiene activa. Quítasela solo si perdió o cambió el celular: entrará con la contraseña y la puede activar de nuevo.</p>
            <form action={resetTwoFactor} className="flex justify-end">
              <input type="hidden" name="userId" value={person.id} />
              <Button type="submit" variant="outline">
                Quitar los dos pasos
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
