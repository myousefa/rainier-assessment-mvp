import type { BoundFilter, EntityInfo } from "@app/shared";
import { useMemo } from "react";
import type { Api } from "../api.ts";
import { useRecords } from "../hooks/useRecords.ts";
import { RecordsTable } from "./RecordsTable.tsx";

type Props = { api: Api; entity: EntityInfo };

/** Every record of one type: a filter with no conditions, run through POST /api/records. */
export function EntityRecords({ api, entity }: Props) {
  // Memoized so the records reload only when the filter really changes.
  const filter = useMemo<BoundFilter>(() => ({ entity: entity.entity }), [entity.entity]);
  const { state, loadMore, retry } = useRecords(api, filter);
  return <RecordsTable entity={entity} records={state} onLoadMore={loadMore} onRetry={retry} />;
}
