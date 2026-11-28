import assert from "node:assert/strict";
import { test } from "node:test";
import { appendUniqueRecords } from "@/lib/crawler/storage";

test("scan storage appends new records without replacing historical records or duplicating IDs", () => {
  const existing = [{ id: "history-1", value: "kept" }];
  const additions = [
    { id: "history-1", value: "duplicate" },
    { id: "scan-2", value: "new" },
    { id: "scan-2", value: "duplicate new" },
  ];

  assert.deepEqual(appendUniqueRecords(existing, additions), [
    { id: "history-1", value: "kept" },
    { id: "scan-2", value: "new" },
  ]);
});
