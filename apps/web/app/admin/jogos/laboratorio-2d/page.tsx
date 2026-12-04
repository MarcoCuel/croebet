import type { Metadata } from "next";
import { AdminAccess } from "@/features/admin/admin-access";
import { TableLaboratory } from "@/features/admin/table-laboratory/table-laboratory";

export const metadata: Metadata = { title: "Laboratório 2D · Admin · Croebet" };

export default function TableLaboratoryPage() {
  return <AdminAccess section="games" content={<TableLaboratory />} />;
}
