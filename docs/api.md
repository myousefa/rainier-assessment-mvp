# HTTP API

The contract between the page and the API. The source of truth for every shape is [`packages/shared/src`](../packages/shared/src). This page explains how the endpoints are used.

**Auth:** every endpoint except `/api/health` needs `Authorization: Bearer <api key>`. A key belongs to exactly one organization (`API_KEYS` in `.env`). The organization never comes from the request body.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/health` | none | `{ "status": "ok" }`, or 503 if the database is down |
| GET | `/api/me` | none | `MeResponse`: the caller's organization and reference date |
| GET | `/api/catalog` | none | `CatalogResponse`: entities, their fields with the operators each allows (name fields allow none: names go through search), relations (with the related record's fields), and table columns |
| POST | `/api/search` | `SearchRequest` | `SearchResponse`: a sentence through the model to records |
| POST | `/api/records` | `RecordsRequest` | `RecordsResponse`: a bound filter to records, with no model call |

## `/api/search`

Turns one sentence into records (design.md §2). The response always has a `status`:

| Status | Rows | The page shows |
|---|---|---|
| `ok` | `page` | The table, the interpretation, and the names it matched |
| `partial` | `page` | The same, plus a warning listing `unapplied` phrases |
| `uninterpretable` | none | `message` and `problems` (what failed) |
| `unsupported` | none | `message`, the `unapplied` phrases that caused it, and `problems`: one sentence per `unapplied` phrase, in the same order, saying why it blocks the result |
| `invalid` | none | "Which did you mean?" listing `names[].candidates` |

HTTP errors use `ErrorResponse`:
- **422 `bad_request`:** empty sentence, over 500 characters, or a malformed body. Length is counted in Unicode code points after trimming, the same way the page's counter counts. It is counted again after Unicode normalization (NFKC), which can turn one character into several, and that count must also be 500 or fewer.
- **401 `unauthorized`:** missing or unknown API key.
- **503 `model_unavailable`:** the model timed out or errored.
- **503 `query_timeout`:** the database query ran longer than 3 seconds.

## `/api/records`

Runs a `BoundFilter` directly. The page uses it to:
- fetch the next page (`cursor` from `page.nextCursor`, sent with the unchanged filter)
- re-run after the user edits filter rows (no cursor)
- browse a tab with no filter (`{ "filter": { "entity": "fund" } }`)

The filter goes through the same field-list checks as a model draft. The sentence checks are skipped, because there is no sentence. In each `RecordRef`, only `id` is input: the API checks it against the field's `referenceTo` type in the caller's organization (an unknown id is a 422) and re-reads `type` and `name` from the database.

A cursor is signed over the organization and the whole filter (entity, where, sort). Sent with any other filter, it is a 422 `bad_request`, so paging can never resume at a position taken from a different query.

## Cell values

A row's `values` are keyed by column. A column that shows a field has the field's name as its key, and the name column comes first. The page uses the key to find the column's field in the catalog, for example for an enum's labels. Money is `{ "amount": "475000000.00", "currency": "EUR" }`, in the currency it is stored in: a fund's target size in the fund's currency, an asset's cost and value as USD sums ([data-model.md](data-model.md) §5.3). The page shows the currency with every amount. Percents and other exact decimals are strings.

## Condition values

A comparison on a money field takes a decimal string in that field's currency, such as `"500000000"`. Only money fields with a single currency offer comparisons; the catalog gives that currency as `FieldInfo.currency` (today: an asset's cost and latest value, in USD). Money fields in mixed currencies, such as a fund's target size, offer only `is_null` and `is_not_null` (design.md §8). Percents are plain numbers: `15` means 15%.

Values outside what the database can compare are a 422 `bad_request`, never a 500. A year (a fund's vintage, a firm's founding year) is a whole number from 1000 to 9999. A relation's count is a whole number from 0 to 1,000,000. A money amount has at most 15 digits before the decimal point and 2 after, such as `"999999999999999.99"`. A date is a real calendar date from `1000-01-01` to `9999-12-31`. Every other number is finite.

## Organizations in the page

The organization switcher lists the development keys from the page's own env (see `apps/web/.env.example`). Switching changes the `Authorization` header and reloads. This is for local development only; production would use real sign-in.
