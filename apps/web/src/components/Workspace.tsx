import type { Entity, EntityInfo } from "@app/shared";
import { useEffect, useRef, useState } from "react";
import type { Api } from "../api.ts";
import { type FilterRow, rowsFromWhere, rowWhere, whereFromRows } from "../filterRows.ts";
import { type RecordsQuery, rowsReadingOf, useRecords } from "../hooks/useRecords.ts";
import { type SearchAnswer, useSearch } from "../hooks/useSearch.ts";
import { ChatIcon, FilterIcon } from "../icons.tsx";
import { AiSearch } from "./AiSearch.tsx";
import { EntityTabs } from "./EntityTabs.tsx";
import { FilterChips } from "./FilterChips.tsx";
import { FilterPopover } from "./FilterPopover.tsx";
import { RecordsTable } from "./RecordsTable.tsx";

/** How long typing in a filter value must pause before the records re-run. */
const TYPING_PAUSE_MS = 300;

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
  // True once the filter rows are edited by hand: AI search then shows how the API read the
  // edited rows, in place of the search's reading.
  const [editedByHand, setEditedByHand] = useState(false);
  const [aiFocusRequests, setAiFocusRequests] = useState(0);
  const aiInput = useRef<HTMLTextAreaElement>(null);
  // The rows' complete conditions the records last ran with, as JSON. An edit that leaves them
  // as they were (an incomplete row, or a value typed and then restored) doesn't re-run.
  const ranWith = useRef<string | undefined>(undefined);
  // A re-run waiting for typing to pause. Any other change cancels it.
  const typingTimer = useRef<number | undefined>(undefined);
  const records = useRecords(api, query);
  const search = useSearch(api, showAnswer);

  // Leaving the page (an organization switch) drops a re-run that is still waiting.
  useEffect(() => () => window.clearTimeout(typingTimer.current), []);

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
    window.clearTimeout(typingTimer.current);
    ranWith.current = JSON.stringify(whereFromRows(nextRows, next.fields));
    setEditedByHand(false);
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

  /** A pick, an added row, or a removed one: the records re-run at once. */
  function changeRows(next: FilterRow[]) {
    window.clearTimeout(typingTimer.current);
    setRows(next);
    rerun(next);
  }

  /** Typing in a value: the records re-run once the typing pauses. */
  function typeRows(next: FilterRow[]) {
    window.clearTimeout(typingTimer.current);
    setRows(next);
    typingTimer.current = window.setTimeout(() => rerun(next), TYPING_PAUSE_MS);
  }

  /** Runs the records for edited rows, unless their complete conditions are the ones last run. */
  function rerun(next: FilterRow[]) {
    const where = whereFromRows(next, entity.fields);
    const conditions = JSON.stringify(where);
    if (conditions === ranWith.current) return;
    ranWith.current = conditions;
    setEditedByHand(true);
    // A fresh run: no first page, so no cursor. The entity and any sort stay.
    setQuery((current) => ({ filter: { ...current.filter, where } }));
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
        <FilterPopover rows={rows} entity={entity} onChange={changeRows} onType={typeRows}>
          <AiSearch
            exchange={search.exchange}
            rowsReading={editedByHand ? rowsReadingOf(records.state, query.filter) : null}
            entities={entities}
            inputRef={aiInput}
            onAsk={search.ask}
          />
        </FilterPopover>
      ) : null}
    </div>
  );
}
