import type { EntityInfo, Page } from "@app/shared";

type Props = {
  entity: EntityInfo;
  page: Page;
  loadingMore: boolean;
  /** False while another filter loads: these rows, and their cursor, are about to be replaced. */
  canLoadMore: boolean;
  moreError: string | null;
  onLoadMore: () => void;
};

/** How many records are shown, and "Load more" while the API has another page. */
export function TableFooter(props: Props) {
  const { entity, page, loadingMore, canLoadMore, moreError, onLoadMore } = props;
  return (
    <div className="table-footer">
      <p className="muted table-count" aria-live="polite">
        <RecordCount entity={entity} shown={page.rows.length} hasMore={page.nextCursor !== null} />
      </p>
      {moreError ? (
        <p className="error-text" role="alert">
          {moreError}
        </p>
      ) : null}
      {page.nextCursor !== null ? (
        <button
          type="button"
          className="btn"
          disabled={loadingMore || !canLoadMore}
          onClick={onLoadMore}
        >
          {loadingMore ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}

/** "No funds.", "1 fund", "3 funds", or "Showing 1–100 funds" while more pages remain. */
function RecordCount({
  entity,
  shown,
  hasMore,
}: {
  entity: EntityInfo;
  shown: number;
  hasMore: boolean;
}) {
  const plural = entity.pluralLabel.toLowerCase();
  const count = shown.toLocaleString("en-US");
  if (shown === 0) return <>No {plural}.</>;
  if (hasMore) {
    return (
      <>
        Showing <strong>1–{count}</strong> {plural}
      </>
    );
  }
  return (
    <>
      <strong>{count}</strong> {shown === 1 ? entity.label.toLowerCase() : plural}
    </>
  );
}
