import { tableVisualPresetSchema, type TableVisualPreset } from "@croebet/shared";
import { managementRequest } from "@/features/admin/management-api";
export const tableSettingsKey = "croebet:table-laboratory:v1";
export function readTableVisualPreset() {
  return managementRequest("/admin/table-visual-settings", tableVisualPresetSchema);
}
export function saveTableVisualPreset(preset: TableVisualPreset) {
  return managementRequest("/admin/table-visual-settings", tableVisualPresetSchema, "PATCH", preset);
}
