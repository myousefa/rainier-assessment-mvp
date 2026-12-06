import type { EntityInfo, FieldType } from "@app/shared";
import type { RecordsState } from "../hooks/useRecords.ts";
import { TypeIcon } from "../icons.tsx";
import { RecordCell } from "./RecordCell.tsx";
import { TableFooter } from "./TableFooter.tsx";

type Props = {
  entity: EntityInfo;
  records: RecordsState;
  onLoadMore: () => void;
  onRetry: () => void;
};

/** Right-aligned with tabular digits, so magnitudes line up. */
const NUMERIC: ReadonlySet<FieldType> = new Set(["number", "percent", "money"]);

/** The records table. Its columns come from the API's page, not from the catalog. */
export function RecordsTable({ entity, records, onLoadMore, onRetry }: Props) {
  // Rows of another record type (the tab just changed) are never shown under this one's tab.
  const page = records.page?.entity === entity.entity ? records.page : null;

  if (records.error) {
    return (
      <div className="table-box">
        <div className="table-message" role="alert">
          <p>{records.error}</p>
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!page) {
    return (
      <div className="table-box" aria-busy="true">
        <p className="table-message">Loading…</p>
      </div>
    );
  }

  const fields = new Map(entity.fields.map((field) => [field.name, field]));
  return (
    <>
      <div className="table-box" aria-busy={records.loading}>
        <table
          aria-label={entity.pluralLabel}
          className={records.loading ? "is-loading" : undefined}
        >
          <thead>
            <tr>
              {page.columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`type-${column.type}${NUMERIC.has(column.type) ? " num" : ""}`}
                >
                  <span className="th-inner">
                    <TypeIcon type={column.type} />
                    {column.label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {page.rows.map((row) => (
              <tr key={row.id}>
                {page.columns.map((column, index) => (
                  <RecordCell
                    key={column.key}
                    column={column}
                    value={row.values[column.key]}
                    field={fields.get(column.key)}
                    isName={index === 0}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TableFooter
        entity={entity}
        page={page}
        loadingMore={records.loadingMore}
        canLoadMore={!records.loading}
        moreError={records.moreError}
        onLoadMore={onLoadMore}
      />
    </>
  );
}
