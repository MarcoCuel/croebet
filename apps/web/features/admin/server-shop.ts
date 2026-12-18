import "server-only";
import { adminQuerySchema, adminShopDetailSchema } from "@croebet/shared";
import { getManagement } from "./server-management";

export function readShopHistoryQuery({ q, offset }: Record<string, string | string[] | undefined>) {
  const parsed = adminQuerySchema.safeParse({ q, offset });
  return parsed.success ? parsed.data : adminQuerySchema.parse({});
}

export function getAdminShopDetail(id: string, { q, offset }: ReturnType<typeof readShopHistoryQuery>) {
  const search = new URLSearchParams({ q, offset: String(offset) });
  return getManagement(`/admin/shop/${id}?${search}`, adminShopDetailSchema);
}
