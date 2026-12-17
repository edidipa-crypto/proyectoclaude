import Link from "next/link";
import { Check, Minus, Pencil, UserPlus } from "lucide-react";

import { ActivityLog } from "@/components/auth/activity-log";
import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getUsers } from "@/lib/data";
import { NAV_ITEMS } from "@/lib/navigation";
import { can, ROLE_LABEL, type Section } from "@/lib/permissions";
import { readSecurityEvents } from "@/lib/security-log";
import { userWithAccess } from "@/lib/session";
import type { Role } from "@/types";

export const metadata = { title: "Usuarios y roles · DieselPro" };

const ROLES: Role[] = ["admin", "asesor", "tecnico", "contabilidad"];
const ROWS: [Section, string][] = [...NAV_ITEMS.map((i) => [i.section, i.title] as [Section, string]), ["costs", "Ver costos y márgenes"]];

export default async function UsersPage() {
  const user = await userWithAccess("users");
  if (!user) return <NoAccess />;
  const [users, events] = await Promise.all([getUsers(), readSecurityEvents().catch(() => [])]);

  return (
    <>
      <PageHeader
        title="Usuarios y roles"
        description="Quién entra al sistema y qué puede ver cada rol."
        actions={
          <Button asChild>
            <Link href="/users/new">
              <UserPlus /> Nuevo usuario
            </Link>
          </Button>
        }
      />
      <section className="grid gap-4 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Usuarios ({users.length})</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Nombre</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Contraseña</TableHead>
                  <TableHead>Dos pasos</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <Link href={`/users/${u.id}`} className="font-medium text-primary hover:underline">
                        {u.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{u.email || "Sin correo: todavía no puede entrar"}</p>
                      {u.phone && <p className="text-xs text-muted-foreground">{u.phone}</p>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{ROLE_LABEL[u.role]}</TableCell>
                    <TableCell>{u.passwordHash ? <Badge variant="success">Asignada</Badge> : <Badge variant="outline">Sin asignar</Badge>}</TableCell>
                    <TableCell>
                      {u.totpSecret ? <Badge variant="success">Activa</Badge> : <Badge variant="outline">No</Badge>}
                    </TableCell>
                    <TableCell>{u.active ? <Badge variant="success">Activo</Badge> : <Badge variant="outline">Inactivo</Badge>}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/users/${u.id}`} aria-label={`Editar a ${u.name}`}>
                          <Pencil /> Editar
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Permisos por rol</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Sección</TableHead>
                  {ROLES.map((r) => (
                    <TableHead key={r} className="text-center">
                      {ROLE_LABEL[r]}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {ROWS.map(([section, label]) => (
                  <TableRow key={section}>
                    <TableCell className="whitespace-nowrap">{label}</TableCell>
                    {ROLES.map((r) => (
                      <TableCell key={r} className="text-center">
                        {can(r, section) ? (
                          <Check className="mx-auto h-4 w-4 text-emerald-600" aria-label="Sí" />
                        ) : (
                          <Minus className="mx-auto h-4 w-4 text-muted-foreground/40" aria-label="No" />
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="xl:order-last xl:col-span-2">
          <CardHeader>
            <CardTitle>Actividad reciente</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <ActivityLog events={events} />
          </CardContent>
        </Card>
      </section>
      <p className="text-xs text-muted-foreground">
        El técnico también puede abrir las OTs que tiene asignadas. Cuando alguien deja el taller, márcalo como inactivo en vez de borrarlo: así se conserva su historial.
      </p>
    </>
  );
}
