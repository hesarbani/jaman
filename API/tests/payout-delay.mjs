import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isolated } from "./harness.mjs";
import seed from "./owner-wallet-fixture.cjs";

const config = JSON.parse(readFileSync(new URL("../src/Jaman.Api/appsettings.Production.json", import.meta.url)));
assert.equal(config.Finance.PayoutDelayDays, 7);
process.env.Finance__PayoutApprovalEnabled = String(config.Finance.PayoutApprovalEnabled);
process.env.Finance__PayoutDelayDays = String(config.Finance.PayoutDelayDays);
await isolated(async ({call,cwd,sql}) => {
  assert(!sql);
  seed(cwd);
  const read = () => call("host", "host/wallet");
  const initial = await read();
  assert.equal(initial.delayDays,7);
  assert.equal(initial.eligible.length,2);
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tehran"}).format(new Date());
  const db = new DatabaseSync(join(cwd,"jaman-demo-v3.db"));
  try {
    const update = db.prepare("UPDATE Bookings SET Arrival=date(?, '-9 days'), Departure=date(?,?) WHERE upper(Id)=upper(?)");
    const id = initial.eligible[0].bookingId;
    for (const [days,available] of [[6,false],[7,true],[8,true]]) {
      assert.equal(update.run(today,today,"-"+days+" days",id).changes,1);
      assert.equal((await read()).eligible.some(x=>x.bookingId===id),available);
    }
  } finally { db.close(); }
  console.log("PASS owner payout unavailable day 6, available days 7 and 8 after checkout");
});
