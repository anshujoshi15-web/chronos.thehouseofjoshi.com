const test = require("node:test");
const assert = require("node:assert/strict");
const { eligible, reminder } = require("../scripts/premium.cjs");
test("premium requires active annual USD 49 plan", () => {
  const price = {
    id: "x",
    unit_amount: 4900,
    currency: "usd",
    recurring: { interval: "year", interval_count: 1 },
  };
  const s = { status: "active", items: { data: [{ price }] } };
  assert(eligible(s, "x"));
  assert(!eligible(s, "y"));
  assert(!eligible({ ...s, status: "canceled" }, "x"));
  price.unit_amount = 1;
  assert(!eligible(s, "x"));
});
test("reminders follow heartbeat and grace windows", () => {
  const day = 86400n,
    v = { state: 0n, lastCheckIn: 0n, timeout: 365n * day };
  assert.equal(reminder(v, 0n), null);
  assert.match(reminder(v, 358n * day).key, /-7$/);
  assert.match(
    reminder(
      { ...v, state: 1n, claimInitiatedAt: 365n * day, grace: 60n * day },
      366n * day,
    ).text,
    /Claim pending/,
  );
  assert.equal(reminder({ ...v, state: 2n }, 400n * day), null);
});
