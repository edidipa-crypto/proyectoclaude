import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getServiceRates } from "@/lib/data";
import { VAT_RATE } from "@/lib/money";
import { userWithAccess } from "@/lib/session";
import { formatCOP } from "@/lib/utils";

export const metadata = { title: "Lista de precios · DieselPro" };

export default async function RatesPage() {
  const user = await userWithAccess("rates");
  if (!user) return <NoAccess />;
  const rates = (await getServiceRates()).filter((r) => r.active);

  return (
    <>
      <PageHeader title="Lista de precios" description={`${rates.length} servicios con tarifa fija. Valores sin IVA; la columna de la derecha muestra el precio con IVA del 19 %.`} />
      <Card>
        <CardContent className="px-0 pb-2 pt-2">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Servicio</TableHead>
                <TableHead className="text-right">Sin IVA</TableHead>
                <TableHead className="text-right">Con IVA</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rates.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatCOP(r.price)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">{formatCOP(Math.round(r.price * (1 + VAT_RATE / 100)))}</TableCell>
                </TableRow>
              ))}
              {rates.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                    Todavía no hay tarifas.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Para agregar, cambiar o quitar un servicio, edita la pestaña Tarifas de la hoja de Google (columna activo = NO lo oculta).
      </p>
    </>
  );
}
