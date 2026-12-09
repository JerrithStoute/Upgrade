import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWritingHelp, WRITING_AREAS } from "./writing-help";

test("writing help: everything on until switched off", () => {
  const all = parseWritingHelp(null);
  for (const a of WRITING_AREAS) assert.equal(all[a.key], true);
  assert.equal(parseWritingHelp("not json").proposals, true);
  assert.equal(parseWritingHelp("[1]").logs, true);
  const some = parseWritingHelp(JSON.stringify({ proposals: false, changeOrders: true }));
  assert.equal(some.proposals, false);
  assert.equal(some.changeOrders, true);
  assert.equal(some.help, true);
});
