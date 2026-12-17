import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { failedAttempts, type SecurityEvent, type SecurityEventType } from "@/lib/security-log";
import { formatDateTime } from "@/lib/utils";

const LABEL: Record<SecurityEventType, string> = {
  intento: "Intento fallido de entrar",
  ingreso: "Entró",
  pide_codigo: "Contraseña correcta, se pidió el código",
  salida: "Cerró sesión",
  cambio_clave: "Cambió su contraseña",
  clave_asignada: "Asignó una contraseña",
  usuario_creado: "Creó un usuario",
  usuario_editado: "Editó un usuario",
  dos_pasos_activado: "Activó los dos pasos",
  dos_pasos_desactivado: "Quitó los dos pasos",
  carga_datos: "Cargó datos desde archivo",
  registro_creado: "Creó un registro",
  cambio_estado: "Cambió el estado de una OT",
};

/** Lo último que ha pasado: quién entró, desde dónde y qué cambió. */
export function ActivityLog({ events }: { events: SecurityEvent[] }) {
  const failed = new Set(failedAttempts(events, Date.now(), Infinity).map((e) => e.attempt));
  const recent = events.filter((e) => e.type !== "intento" || failed.has(e.attempt)).slice(-40).reverse();
  if (recent.length === 0) return <p className="px-6 pb-4 text-sm text-muted-foreground">Todavía no hay actividad registrada.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Cuándo</TableHead>
          <TableHead>Qué pasó</TableHead>
          <TableHead>Quién</TableHead>
          <TableHead>Detalle</TableHead>
          <TableHead>Dirección IP</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {recent.map((e, i) => (
          <TableRow key={`${e.at}-${i}`}>
            <TableCell className="whitespace-nowrap">{formatDateTime(e.at)}</TableCell>
            <TableCell className="whitespace-nowrap">{e.type === "intento" ? <Badge variant="destructive">{LABEL.intento}</Badge> : (LABEL[e.type] ?? e.type)}</TableCell>
            <TableCell className="break-words">{e.user}</TableCell>
            <TableCell>{e.detail}</TableCell>
            <TableCell className="font-mono text-xs">{e.ip}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
