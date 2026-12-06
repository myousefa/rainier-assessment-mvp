# The page

The page is one screen, the Library (`apps/web`). These wireframes are drawn from the running page. They show layout and behavior, not visual design, and each part names the API call behind it ([api.md](api.md)).

**Key:** `[ ]` is a button, input, or dropdown (`▾`). `( )` is a tag or chip. `×` removes. `AI` marks a filter row that came from AI search.

## 1. Browsing a tab

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [R] Rainier Library                   Data as of 1 Nov 2026   Viewing as [Alder Family Office ▾] │
│                                                                                                  │
│ Library                                                                                          │
│ Every record your organization holds. Describe what you want in a sentence, and AI search        │
│ finds the matching records.                                                                      │
│                                                                                                  │
│ [Funds]  Assets  Firms  Vehicles  People                                        [≡]  [AI search] │
│ ──────────────────────────────────────────────────────────────────────────────────────────────── │
│ Name                  │ Manager         │ Strategy │ Geography │ Status       │ Net IRR │ …      │
│ ──────────────────────┼─────────────────┼──────────┼───────────┼──────────────┼─────────┼──      │
│ Alpine Credit Fund I  │ Alpine Advisors │ (Credit) │ (Europe)  │ (Closed)     │ 7.65%   │        │
│ Alpine Buyout Fund I  │ Alpine Partners │ (Buyout) │ (Global)  │ (Harvesting) │ 15.39%  │        │
│ Alpine Buyout Fund II │ Alpine Partners │ (Buyout) │ (Europe)  │ (Closed)     │ 8.38%   │        │
│ …                     │                 │          │           │              │         │        │
│                                                                                                  │
│ Showing 1–50 funds                                                                   [Load more] │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Header:** "Data as of" is the organization's reference date, from `GET /api/me`. Relative dates in a sentence ("last quarter", "since March") count from it. "Viewing as" switches between the development keys in the page's env; switching changes the API key and reloads.
- **Tabs:** one per record type in `GET /api/catalog`. A tab opens with no filter: `POST /api/records` with `{ "filter": { "entity": "fund" } }`. Changing tabs clears the filter rows and the last search.
- **Table:** the columns come from the page's `columns`, with the name first. Enums show as tags, money with its currency, and an unknown value as `—`. Wide tables scroll sideways.
- **Footer:** the count, and **Load more** while the page has a `nextCursor`. Each page is 50 rows.

## 2. The filter panel

The filter button (`≡`) opens the panel. **AI search** opens it too and puts the cursor in the sentence box. Escape closes it.

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [R] Rainier Library                   Data as of 1 Nov 2026   Viewing as [Alder Family Office ▾] │
│                                                                                                  │
│ Library                                                                                          │
│ Every record your organization holds. Describe what you want in a sentence, and AI search        │
│ finds the matching records.                                                                      │
│                                                                                                  │
│ [Funds]  Assets  Firms  Vehicles  People                                        [≡]  [AI search] │
│ ──────────────────────────────────────────────────────────────────────────────────────────────── │
│ Name                  │ Manager             ┌──────────────────────────────────────────────────┐ │
│ ──────────────────────┼────────────────     │ Filters                                Clear all │ │
│ Alpine Credit Fund I  │ Alpine Advisors     │ Where [Strategy ▾] [is any of ▾] [Choose…    ] × │ │
│ Alpine Buyout Fund I  │ Alpine Partners     │ + Add filter                                     │ │
│ Alpine Buyout Fund II │ Alpine Partners     │──────────────────────────────────────────────────│ │
│ …                     │                     │ AI search         Describe the records you want. │ │
│                                             │ (Funds from Kestrel Partners with a net IRR of   │ │
│                                             │  at least 15%)                                   │ │
│                                             │ (Assets we hold through Alder Holdings that have │ │
│                                             │  not been valued since March)                    │ │
│                                             │ (Firms that manage more than one buyout fund)    │ │
│                                             │ ┌──────────────────────────────────────────────┐ │ │
│                                             │ │ e.g. Funds from Kestrel Partners with…    [↑]│ │ │
│                                             │ └──────────────────────────────────────────────┘ │ │
│                                             └──────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Filter rows:** each row is a field, a comparison, and a value, joined by "and". The field and comparison lists come from the catalog, so a row can only say what the API accepts. The value input suits the field: a checkbox list for "is any of", Yes/No, a number (with `%` for percents), a date (two dates for "during"), or an amount in the field's currency for single-currency money (USD today).
- **Re-running:** picking from a list, adding a row, or removing one re-runs `POST /api/records` at once. Typing a value re-runs once typing pauses for 300 ms. An incomplete row is left out. None of this calls the model.
- **AI search:** clicking an example sentence sends it. Enter sends; Shift+Enter starts a new line. A counter appears at 450 characters, and over 500 the send button is disabled.

## 3. After an AI search

`POST /api/search` with the sentence. With status `ok`:

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [R] Rainier Library                   Data as of 1 Nov 2026   Viewing as [Alder Family Office ▾] │
│                                                                                                  │
│ Library                                                                                          │
│ Every record your organization holds. Describe what you want in a sentence, and AI search        │
│ finds the matching records.                                                                      │
│                                                                                                  │
│ [Funds]  Assets  Firms  Vehicles  People                             [≡ Filter · 2]  [AI search] │
│ ──────────────────────────────────────────────────────────────────────────────────────────────── │
│ (AI Manager: Kestrel Partners ×)  (AI Net IRR: ≥ 15% ×)                                          │
│                                                                                                  │
│ Name                   │ Manager            ┌──────────────────────────────────────────────────┐ │
│ ───────────────────────┼─────────────────   │ Filters                                Clear all │ │
│ Kestrel Growth Fund I  │ Kestrel Partners   │ Where [Manager is Kestrel Partners         AI] × │ │
│ Kestrel Growth Fund II │ Kestrel Partners   │ and   [Net IRR ▾] [≥  ▾] [            15 % AI] × │ │
│                                             │ + Add filter                                     │ │
│                                             │──────────────────────────────────────────────────│ │
│                                             │ AI search                                        │ │
│                                             │      (Funds from Kestrel Partners with a net IRR │ │
│                                             │                                 of at least 15%) │ │
│                                             │ ┌──────────────────────────────────────────────┐ │ │
│                                             │ │ Funds where manager is Kestrel Partners and  │ │ │
│                                             │ │ net IRR is at least 15%                      │ │ │
│                                             │ │ (Matched Kestrel Partners)                   │ │ │
│                                             │ └──────────────────────────────────────────────┘ │ │
│                                             │ ┌──────────────────────────────────────────────┐ │ │
│                                             │ │ Ask something new                         [↑]│ │ │
│                                             │ └──────────────────────────────────────────────┘ │ │
│                                             └──────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **The thread:** the sentence as a bubble, then the reply card: the `interpretation`, a chip for each matched name (hovering shows the text as typed and any near names), and each assumption, such as "March is March 2026, the latest one by 1 Nov 2026."
- **The filter becomes rows:** the response's `filter` is shown as ordinary filter rows marked `AI`, and as chips above the table. The page switches to the tab of the record type the sentence asked for, and the filter button shows how many rows are active.
- **Editing:** a row with a field, comparison, and value can be edited; editing it removes its `AI` mark. A row the editor can't show as dropdowns (a record name, a relation, or an "or") is read-only text that can only be removed. After any edit, the card's title shows how the API reads the edited rows, with "Filter rows edited since this search."

## 4. The other answers

Only the reply card changes. When no rows come back, the table and the filter rows stay as they were.

**`partial`:** the rows come back, with each phrase that was left out and why. Leaving it out can only add rows.

```text
┌────────────────────────────────────────────────────────────────┐
│ Funds where strategy is Buyout                                 │
│ • Not applied: “with strong ESG ratings” (no field             │
│   holds this). Leaving it out can only add rows, so            │
│   some results may not match it.                               │
└────────────────────────────────────────────────────────────────┘
```

**`invalid`:** a name matched several records, or none. The candidates are for reading: the user rephrases with the full name. For a name that matches nothing, the card says "Nothing in your library is called “…”" and lists similar names, if any. A name that exists only in another organization reads the same as one that exists nowhere.

```text
┌────────────────────────────────────────────────────────────────┐
│ Which did you mean?                                            │
│ A name in this sentence matches no record or more than         │
│ one, so no records are shown.                                  │
│ “Alpine” matches 4 records:                                    │
│ ┌────────────────────────────┐ ┌────────────────────────────┐  │
│ │ Alpine Advisors            │ │ Alpine Capital             │  │
│ │ Firm · Manager · Stockholm │ │ Firm · Manager · New York  │  │
│ └────────────────────────────┘ └────────────────────────────┘  │
│ ┌────────────────────────────┐ ┌────────────────────────────┐  │
│ │ Alpine Investment Mgmt     │ │ Alpine Partners            │  │
│ │ Firm · Manager · Berlin    │ │ Firm · Manager · London    │  │
│ └────────────────────────────┘ └────────────────────────────┘  │
│ Rephrase the sentence with the full name you mean.             │
└────────────────────────────────────────────────────────────────┘
```

**`unsupported` and `uninterpretable`:** no rows. `unsupported` lists why each phrase blocks the result. `uninterpretable` says "This sentence couldn't be turned into a filter." and lists what failed.

```text
┌────────────────────────────────────────────────────────────────┐
│ Part of this sentence can't be applied, and leaving it         │
│ out could change which records match, so no records            │
│ are shown.                                                     │
│ • "The top 5" asks for an order or a limit that can't          │
│   be applied.                                                  │
│ No rows came back: the table and filters are as they were.     │
└────────────────────────────────────────────────────────────────┘
```

**Errors:** a `503` or `422` from `/api/search` shows as a banner in the card's place, with a hint for each code. A sentence over 500 characters, a model timeout, and a query over 3 seconds each have their own wording.

```text
┌────────────────────────────────────────────────────────────────┐
│ ! AI search is unavailable right now. The model didn't         │
│   answer. Try again shortly.                                   │
│ Try again in a moment, or use the filter rows, which           │
│ don't need AI. No rows came back: the table and filters        │
│ are as they were.                                              │
└────────────────────────────────────────────────────────────────┘
```

## 5. Loading and errors in the table

| State | The table shows |
|---|---|
| Loading | "Loading…" |
| The records call failed | the error and **Try again** |
| No matches | "No funds." (the tab's record type) |
| Load more failed | the error under the count; the rows already shown stay |
