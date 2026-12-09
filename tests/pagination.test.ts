import assert from "node:assert/strict";
import test from "node:test";

import { visiblePages } from "../src/lib/pagination.ts";

test("la pagination affiche toutes les pages quand elles tiennent", () => {
  assert.deepEqual(visiblePages(2, 4), [1, 2, 3, 4]);
});

test("une longue pagination garde les extrémités et les pages voisines", () => {
  assert.deepEqual(visiblePages(4, 501), [1, 2, 3, 4, 5, null, 501]);
  assert.deepEqual(visiblePages(250, 501), [1, null, 249, 250, 251, null, 501]);
  assert.deepEqual(visiblePages(500, 501), [1, null, 497, 498, 499, 500, 501]);
});
