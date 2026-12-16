import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";
process.env.Campaigns__Enabled = "true";
await isolated(async ({ call }) => {
  const route = "admin/campaigns",
    host = "host/campaigns";
  const make = async (owner) => {
    const id = await call(owner, "stays", {
      title: "ویلا سبز",
      city: "رامسر",
      kind: "ویلا",
      description: "شرح اقامتگاه",
      capacity: 3,
      picture: 0,
      rateIrr: 100000,
    });
    const find = async () => (await call(owner, "workspace")).stays.find((x) => x.id === id);
    await call("admin", "stays/" + id + "/review", {
      status: "published",
      version: (await find()).version,
      reason: "بررسی اقامتگاه",
    });
    return find();
  };
  const s = await make("host"),
    other = await make("host2");
  const terms = {
    code: "WINTER",
    percentBps: 1500,
    capIrr: 25000,
    minIrr: 100000,
    minNights: 2,
    maxUses: 2,
    perGuest: 1,
    enabled: true,
  };
  const fixed = { code: "FIXED", fixedIrr: 20000, minNights: 1, maxUses: 1, enabled: true };
  const now = Date.now();
  const input = {
    id: randomUUID(),
    action: "create",
    revision: 0,
    enabled: true,
    name: "سفر آزمایشی",
    startsUtc: new Date(now - 86400000),
    endsUtc: new Date(now + 86400000),
    budgetIrr: 40000,
    stayIds: [s.id],
    codes: [terms, fixed],
    reason: "مدیریت کد تخفیف",
  };
  const save = (x, status = 200, actor = "host") =>
    call(actor, actor === "admin" ? route : host, x, status, "PUT");
  await call("guest", route, undefined, 403);
  await call("operator", route, input, 403, "PUT");
  await save({ ...input, stayIds: [other.id] }, 403);
  await save({ ...input, codes: [{ ...terms, fixedIrr: 100 }] }, 400);
  await save(input);
  await save({ ...input, id: randomUUID() }, 409, "admin");
  assert.equal((await call("host2", host)).rows.length, 0);
  const edit = { ...input, action: "edit", revision: 1 };
  const get = () => call("admin", route + "?id=" + input.id);
  const today = (await call("guest", "workspace")).today;
  const day = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
  const booking = (i, code = "winter") => ({
    stayId: s.id,
    version: s.version,
    arrival: day(i),
    departure: day(i + 2),
    guests: 2,
    discountCode: code,
    expectedIrr: 175000,
  });
  const quote = (b, status = 200, actor = "guest") => call(actor, "bookings/quote", b, status, "PUT");
  const preview=await quote(booking(10));
  assert.equal(preview.totalIrr,175000);
  assert.equal(preview.grossIrr,200000);
  assert.equal(preview.discountIrr,25000);
  assert.equal(preview.discount.percentBps,1500);
  assert.equal(preview.discount.capIrr,25000);
  assert.equal(preview.guestFeeIrr+preview.taxIrr,0);
  assert.equal((await quote(booking(10,"FIXED"))).discount.fixedIrr,20000);
  await call("guest","bookings",{...booking(10),expectedGrossIrr:190000},409);
  await quote({ ...booking(10), departure: day(11) }, 409);
  await quote({ ...booking(10), stayId: other.id, version: other.version }, 409);
  const alerts = "guest/price-alerts";
  const alertId = await call("guest",alerts,{action:"create",trip:booking(10)},200,"PUT");
  const alert = async()=> (await call("guest",alerts)).find(x=>x.id===alertId);
  const checkAlert = async()=>{
    await call("guest",alerts,{action:"check",id:alertId,revision:(await alert()).revision},200,"PUT");
    return alert();
  };
  assert.equal((await alert()).discountCode,"WINTER");
  assert.equal((await alert()).initialIrr,preview.totalIrr);
  await save({ ...edit, suspended: true }, 200, "admin");
  assert.equal((await checkAlert()).currentIrr,null);
  await quote(booking(10), 409);
  await save({ ...edit, revision: 2 }, 403);
  await save({ ...edit, revision: 2 }, 200, "admin");
  await save(edit, 409);
  assert.equal((await checkAlert()).currentIrr,preview.totalIrr);
  assert.equal((await get()).rows[0].spentIrr,0);
  assert(!(await call("guest","notifications")).items.some(x=>x.kind==="price.drop"));
  await call("guest", "bookings", { ...booking(10), expectedIrr: 1 }, 409);
  const key = randomUUID();
  const id = await call("guest", "bookings", booking(10), 200, "POST", key);
  assert.equal(await call("guest", "bookings", booking(10), 200, "POST", key), id);
  await call("guest", "bookings", booking(10, "FIXED"), 409, "POST", key);
  assert.equal((await get()).rows[0].spentIrr, 25000);
  const receipt = (await call("guest", "workspace")).bookings.find((x) => x.id === id);
  assert.equal(receipt.totalIrr, 175000);
  assert.equal(receipt.discountIrr, 25000);
  const scope="guest/costs?bookingId="+id;
  await call("guest2",scope,undefined,404);
  await call("host",scope,undefined,403);
  const statement=await call("guest",scope);
  assert.equal(statement.discountCode,"WINTER");
  assert.equal(statement.totalIrr,preview.totalIrr);
  assert.equal(statement.discountIrr,preview.discountIrr);
  assert.equal(statement.grossIrr,preview.grossIrr);
  assert.deepEqual(statement.charges.map(x=>[x.night,x.rateIrr,x.source]),[[day(10),100000,"base"],[day(11),100000,"base"]]);
  await quote(booking(15), 409);
  await quote(booking(15, "FIXED"), 409, "guest2");
  await call("guest", "bookings/" + id, { status: "cancelled", reason: "انصراف از سفر" });
  assert.equal((await get()).rows[0].spentIrr, 0);
  assert.deepEqual(await call("guest",scope),statement);
  const redeem = (i) => call("guest", "bookings", { ...booking(i, "FIXED"), expectedIrr: 180000 }, null);
  assert.deepEqual((await Promise.all([redeem(20), redeem(30)])).sort(), [200, 409]);
  const page = await get();
  assert.equal(page.rows[0].spentIrr, 20000);
  assert.equal(page.uses.length, 2);
  assert.equal(page.history.length, 3);
  await save({ ...edit, revision: 3, enabled: false });
  await quote(booking(10), 409);
  await save({ ...edit, revision:4, budgetIrr:10000 },409);
  await save({ ...edit, revision:4, budgetIrr:100000, endsUtc:new Date(now-3000) });
  await quote(booking(10),409);
  await save({ ...edit, revision:5, budgetIrr:100000, startsUtc:new Date(now+7200000) });
  await quote(booking(10),409);
  await save({ ...edit, revision:6, budgetIrr:100000, codes:[{...terms,enabled:false},fixed] });
  await quote(booking(10),409);
  await save({ ...edit, revision:7, budgetIrr:100000 });
  await call("guest","bookings",booking(40));
  await quote(booking(45),409);
  await quote(booking(45),200,"guest2");
  const shared={...input,id:randomUUID(),budgetIrr:30000,codes:[{...fixed,code:"ALPHA"},{...fixed,code:"BETA"}]};
  await save(shared);
  const spend=(i,code)=>call("guest","bookings",{...booking(i,code),expectedIrr:180000},null);
  assert.deepEqual((await Promise.all([spend(50,"ALPHA"),spend(60,"BETA")])).sort(),[200,409]);
  console.log("PASS access, scope, expiry, scheduling, guest limits, caps, cancellation, pause, replay, quota and shared budget races, audit");
});
