import type { ComponentProps } from "react";
import { ListFilterBar } from "@/components/shared/list-filter-bar";

export { ListFilterCount as AdminFilterCount } from "@/components/shared/list-filter-bar";

export function AdminListHeader(props: ComponentProps<typeof ListFilterBar>) {
  return <ListFilterBar {...props} slot="admin-list-header" />;
}
