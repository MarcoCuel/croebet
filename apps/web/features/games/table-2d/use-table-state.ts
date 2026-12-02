import { useState } from "react";

/** Keep visual identities local to a contiguous sequence for the same viewer. */
export function useTableState<View, State>(
  view: View, revision: number, scope: string, reconcile: (view: View, previous?: State) => State,
) {
  const [snapshot, setSnapshot] = useState(() => ({ view, revision, scope, state: reconcile(view) }));
  if (snapshot.view === view && snapshot.revision === revision && snapshot.scope === scope) return snapshot.state;
  const contiguous = snapshot.scope === scope && revision >= snapshot.revision && revision <= snapshot.revision + 1;
  const state = reconcile(view, contiguous ? snapshot.state : undefined);
  setSnapshot({ view, revision, scope, state });
  return state;
}
