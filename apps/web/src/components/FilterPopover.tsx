import type { EntityInfo } from "@app/shared";
import type { ReactNode } from "react";
import { editableFields, type FilterRow, newRow } from "../filterRows.ts";
import { PlusIcon } from "../icons.tsx";
import { FilterRowEditor, ReadOnlyFilterRow } from "./FilterRowEditor.tsx";

type Props = {
  rows: FilterRow[];
  entity: EntityInfo;
  /** Picks, adds and removes: the records re-run at once. */
  onChange: (rows: FilterRow[]) => void;
  /** Typing in a value: the records re-run once the typing pauses. */
  onType: (rows: FilterRow[]) => void;
  /** AI search, at the bottom of the popover. */
  children: ReactNode;
};

/** The filter rows: "Where … and …", Add filter, Clear all, then AI search. */
export function FilterPopover({ rows, entity, onChange, onType, children }: Props) {
  const fields = editableFields(entity.fields);
  const [firstField] = fields;
  const withRow = (next: FilterRow) => rows.map((row) => (row.key === next.key ? next : row));
  const remove = (key: string) => onChange(rows.filter((row) => row.key !== key));

  return (
    <section className="popover" aria-label="Filters">
      <div className="menu-head">
        <h2>Filters</h2>
        <button
          type="button"
          className="link-btn"
          disabled={rows.length === 0}
          onClick={() => onChange([])}
        >
          Clear all
        </button>
      </div>
      <div className="filter-rows">
        {rows.length === 0 ? <p className="muted small">No filters yet.</p> : null}
        {rows.map((row, position) =>
          row.kind === "editable" ? (
            <FilterRowEditor
              key={row.key}
              row={row}
              position={position}
              fields={fields}
              onChange={(next) => onChange(withRow(next))}
              onType={(next) => onType(withRow(next))}
              onRemove={() => remove(row.key)}
            />
          ) : (
            <ReadOnlyFilterRow
              key={row.key}
              row={row}
              position={position}
              entity={entity}
              onRemove={() => remove(row.key)}
            />
          ),
        )}
        <button
          type="button"
          className="add-btn"
          disabled={!firstField}
          onClick={() => firstField && onChange([...rows, newRow(firstField)])}
        >
          <PlusIcon />
          Add filter
        </button>
      </div>
      {children}
    </section>
  );
}
