import { describe, expect, it } from "vitest";

import { can, type Section } from "./permissions";

const ALL: Section[] = ["dashboard", "technician", "work-orders", "rates", "clients", "inventory", "third-party", "billing", "receivables", "payables", "expenses", "costs", "import", "users"];
const sections = (role: Parameters<typeof can>[0]) => ALL.filter((s) => can(role, s));

describe("lo que ve cada rol", () => {
  it("el administrador ve todo", () => expect(sections("admin")).toEqual(ALL));
  it("contabilidad ve toda la información y carga archivos, pero no administra usuarios", () =>
    expect(sections("contabilidad")).toEqual(ALL.filter((s) => s !== "users")));
  it("el técnico solo ve sus trabajos y el inventario, sin costos", () => expect(sections("tecnico")).toEqual(["technician", "inventory"]));
});
