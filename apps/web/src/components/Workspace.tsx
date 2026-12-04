import type { Entity, EntityInfo } from "@app/shared";
import { useEffect, useState } from "react";
import type { Api } from "../api.ts";
import { type FilterRow, rowWhere, whereFromRows } from "../filterRows.ts";
import { type RecordsQuery, useRecords } from "../hooks/useRecords.ts";
import { FilterIcon } from "../icons.tsx";
import { EntityTabs } from "./EntityTabs.tsx";
import { FilterChips } from "./FilterChips.tsx";
import { FilterPopover } from "./FilterPopover.tsx";
import { RecordsTable } from "./RecordsTable.tsx";

type Props = {
  api: Api;
  entities: EntityInfo[];
  initialEntity: EntityInfo;
  onEntityChange: (entity: Entity) => void;
};

/** The tabs, the filter rows, and the records they select. */
export function Workspace({ api, entities, initialEntity, onEntityChange }: Props) {
  const [entity, setEntity] = useState(initialEntity);
  const [rows, setRows] = useState<FilterRow[]>([]);
  const [query, setQuery] = useState<RecordsQuery>({ filter: { entity: initialEntity.entity } });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const records = useRecords(api, query);

  useEffect(() => {
    if (!filtersOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [filtersOpen]);

  /** A tab starts with no filter: every record of that type. */
  function selectTab(next: EntityInfo) {
    setEntity(next);
    setRows([]);
    setQuery({ filter: { entity: next.entity } });
    onEntityChange(next.entity);
  }

  /** Rows edited by hand. The records re-run only when the complete conditions change. */
  function changeRows(next: FilterRow[]) {
    const where = whereFromRows(next, entity.fields);
    const changed = JSON.stringify(where) !== JSON.stringify(whereFromRows(rows, entity.fields));
    setRows(next);
    if (changed) setQuery({ filter: { ...query.filter, where } });
  }

  const activeCount = rows.filter((row) => rowWhere(row, entity.fields) !== null).length;

  return (
    <div className="workspace">
      <div className="toolbar">
        <EntityTabs entities={entities} selected={entity.entity} onSelect={selectTab} />
        <div className="tools">
          <button
            type="button"
            className={`tool${activeCount > 0 ? " is-on" : ""}${filtersOpen ? " is-open" : ""}`}
            aria-label={activeCount > 0 ? undefined : "Filter"}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <FilterIcon />
            {activeCount > 0 ? `Filter · ${activeCount}` : null}
          </button>
        </div>
      </div>

      <FilterChips
        rows={rows}
        entity={entity}
        onRemove={(key) => changeRows(rows.filter((row) => row.key !== key))}
      />
      <RecordsTable
        entity={entity}
        records={records.state}
        onLoadMore={records.loadMore}
        onRetry={records.retry}
      />

      {filtersOpen ? (
        <FilterPopover rows={rows} entity={entity} onChange={changeRows}>
          {null}
        </FilterPopover>
      ) : null}
    </div>
  );
}
