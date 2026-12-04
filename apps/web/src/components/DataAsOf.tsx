import type { Api } from "../api.ts";
import { formatDate } from "../format.ts";
import { useRequest } from "../hooks/useRequest.ts";

/** "Data as of 1 Nov 2026": the organization's reference date, which relative dates count from. */
export function DataAsOf({ api }: { api: Api }) {
  const { state } = useRequest(api.me);
  // The date only explains the results, so the header simply leaves it out if it can't load.
  if (state.status !== "ready") return null;
  return (
    <span className="muted small" title="Relative dates such as “last month” count from this date.">
      Data as of {formatDate(state.data.referenceDate)}
    </span>
  );
}
