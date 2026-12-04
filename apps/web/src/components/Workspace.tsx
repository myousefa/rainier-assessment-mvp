import type { Entity, EntityInfo } from "@app/shared";
import { useEffect, useRef, useState } from "react";
import type { Api } from "../api.ts";
import { type FilterRow, rowsFromWhere, rowWhere, whereFromRows } from "../filterRows.ts";
import { type RecordsQuery, useRecords } from "../hooks/useRecords.ts";
import { type SearchAnswer, useSearch } from "../hooks/useSearch.ts";
import { ChatIcon, FilterIcon } from "../icons.tsx";
import { AiSearch } from "./AiSearch.tsx";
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

/** The tabs, the filter rows, AI search, and the records they select. */
export function Workspace({ api, entities, initialEntity, onEntityChange }: Props) {
  const [entity, setEntity] = useState(initialEntity);
  const [rows, setRows] = useState<FilterRow[]>([]);
  const [query, setQuery] = useState<RecordsQuery>({ filter: { entity: initialEntity.entity } });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [aiFocusRequests, setAiFocusRequests] = useState(0);
  const aiInput = useRef<HTMLTextAreaElement>(null);
  const records = useRecords(api, query);
  const search = useSearch(api, showAnswer);

  useEffect(() => {
    if (!filtersOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [filtersOpen]);

  // Runs after the popover has rendered, so the box exists to take the focus.
  useEffect(() => {
    if (aiFocusRequests > 0) aiInput.current?.focus();
  }, [aiFocusRequests]);

  function switchTo(next: EntityInfo, nextRows: FilterRow[], nextQuery: RecordsQuery) {
    setEntity(next);
    setRows(nextRows);
    setQuery(nextQuery);
    onEntityChange(next.entity);
  }

  /** A tab starts with no filter: every record of that type. The last search no longer applies. */
  function selectTab(next: EntityInfo) {
    search.clear();
    switchTo(next, [], { filter: { entity: next.entity } });
  }

  /** Rows came back: show them on their record type's tab, with the filter as rows. */
  function showAnswer(answer: SearchAnswer) {
    const { filter, page } = answer;
    const next = entities.find((info) => info.entity === filter.entity) ?? entity;
    switchTo(next, rowsFromWhere(filter.where, next.fields), { filter, firstPage: page });
  }

  /** Rows edited by hand. The records re-run only when the complete conditions change. */
  function changeRows(next: FilterRow[]) {
    const where = whereFromRows(next, entity.fields);
    const changed = JSON.stringify(where) !== JSON.stringify(whereFromRows(rows, entity.fields));
    setRows(next);
    if (changed) setQuery({ filter: { ...query.filter, where } });
  }

  function openAiSearch() {
    setFiltersOpen(true);
    setAiFocusRequests((count) => count + 1);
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
          <button type="button" className="ai-button" onClick={openAiSearch}>
            <ChatIcon />
            AI search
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
          <AiSearch
            exchange={search.exchange}
            entities={entities}
            inputRef={aiInput}
            onAsk={search.ask}
          />
        </FilterPopover>
      ) : null}
    </div>
  );
}
