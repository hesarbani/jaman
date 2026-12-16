import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
process.env.FinanceDemo = "true";
process.env.Finance__AdjustmentWalletCode = "DEMO-ADJUSTMENTS";
await isolated(async ({ call, sql, connection, cwd }) => {
  const execute = (query) =>
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `
$ErrorActionPreference='Stop'
$c=[System.Data.SqlClient.SqlConnection]::new($env:WALLET_DB)
$c.Open()
try{
$cmd=$c.CreateCommand()
$cmd.CommandText=$env:WALLET_SQL
$cmd.ExecuteNonQuery()
}finally{$c.Dispose()}
`,
      ],
      {
        env: { ...process.env, WALLET_DB: connection, WALLET_SQL: query },
        windowsHide: true,
        stdio: "pipe",
      },
    );
  if (sql) {
    assert.match(connection, /Database=JamanCheck_[a-f0-9]{32};/);
    execute(`
DECLARE @a uniqueidentifier=NEWID(),@c uniqueidentifier=NEWID(),@h uniqueidentifier=NEWID();
INSERT Wallets(Id,Code,Kind,UserId,CreatedUtc) VALUES(@c,'CLEAR','clearing',NULL,SYSUTCDATETIME()),(@a,'DEMO-ADJUSTMENTS','platform',NULL,SYSUTCDATETIME()),(@h,'W-2001','host','host',SYSUTCDATETIME());
INSERT LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc) VALUES(NEWID(),@c,@a,250000000,'test1',SYSUTCDATETIME()),(NEWID(),@c,@h,27000000,'test2',SYSUTCDATETIME());
INSERT BankAccounts(Id,UserId,ProviderToken,LastFour) VALUES(@h,'host','test','1111');
INSERT Settlements(Id,UserId,WalletId,BankAccountId,AmountIrr,Status,RequestKey,CreatedUtc) VALUES(@h,'host',@h,@h,5000000,'pending','test3',SYSUTCDATETIME());
`);
  }
  const path = "admin/wallets";
  const read = (suffix = "", actor = "admin", code = 200) => call(actor, path + suffix, undefined, code);
  const change = (body, code = 200, actor = "admin") =>
    call(actor, path + "/change", { reason: "Review correction", ...body }, code, "PUT");
  for (const role of ["operator", "host", "guest"]) await read("", role, 403);
  await read("?page=0", "admin", 400);
  const all = await read();
  assert.equal(all.reserved, "5000000");
  const host = (await read("?q=W-2001")).items[0];
  assert.equal(host.available, "22000000");
  assert.equal(host.balance, "27000000");
  const detail = () => read("/" + host.id);
  assert.equal((await detail()).item.name, host.name);
  await read("/" + host.id + "?direction=foo", "admin", 400);
  const cmd = (action, revision, amountIrr) => ({
    action,
    revision,
    id: randomUUID(),
    walletId: host.id,
    amountIrr,
  });
  const role = (operation, revision, body) =>
    call(
      "admin",
      "admin/roles",
      { operation, revision, reason: "Assign wallet role", ...body },
      200,
      "PUT",
    );
  await role("create", 0, { name: "Wallet manager", permissions: ["wallets.read"] });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Wallet manager").id;
  await role("members", 1, { id: rid, members: ["operator"] });
  await change(cmd("freeze", 0), 403, "operator");
  await change(cmd("debit", 0, "22000001"), 409);
  await change(cmd("credit", 0, "0"), 400);
  await change(cmd("credit", 0, "250000001"), 409);
  const credit = cmd("credit", 0, "100001");
  await change(credit);
  await change(credit);
  await change({ ...credit, amountIrr: "999" }, 409);
  assert.equal((await read("/requests?status=pending", "operator")).items[0].reason, null);
  assert.equal((await detail()).item.balance, "27000000");
  const approve = (id) => ({ id, action: "approve" });
  await change(approve(credit.id), 403);
  await change(approve(credit.id), 403, "operator");
  await role("edit", 2, {
    name: "Wallet manager",
    id: rid,
    permissions: ["wallets.read", "wallets.approve"],
  });
  const responses = await Promise.all([1, 2].map(() => change(approve(credit.id), null, "operator")));
  assert(responses.includes(200) && responses.every((x) => [200, 409].includes(x)));
  await change(approve(credit.id), 200, "operator");
  const updated = await detail();
  assert.equal(updated.item.balance, "27100001");
  const t = updated.statement.items.find((x) => x.canReverse);
  assert.equal(t.amountIrr, "100001");
  assert.equal((await read("/" + host.id + "?direction=credit&q=" + t.id)).statement.total, 1);
  const reverse = { ...cmd("reverse", 2), originalId: t.id };
  await change(reverse);
  assert.equal((await read("/requests?status=pending")).items[0].direction, "debit");
  await change(approve(reverse.id), 200, "operator");
  assert.equal((await detail()).item.balance, "27000000");
  await change({ ...cmd("reverse", 4), originalId: t.id }, 409);
  const freeze = cmd("freeze", 4);
  await change(freeze);
  await change(approve(freeze.id), 200, "operator");
  assert.equal((await detail()).item.available, "0");
  assert.equal((await read("?status=frozen")).total, 1);
  await change(cmd("debit", 6, "100"), 409);
  if (sql) {
    assert.throws(
      () =>
        execute(`INSERT LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc)
      SELECT NEWID(),a.Id,b.Id,1,'frozen-test',SYSUTCDATETIME() FROM Wallets a CROSS JOIN Wallets b
      WHERE a.Code='W-2001' AND b.Code='DEMO-ADJUSTMENTS'`),
      (e) => e.stderr.toString().includes("Frozen wallet"),
    );
  }
  const unfreeze = cmd("unfreeze", 6);
  await change(unfreeze);
  await change(approve(unfreeze.id), 200, "operator");
  const debit = cmd("debit", 8, "100");
  await change(debit);
  await change({ id: debit.id, action: "reject" }, 200, "operator");
  const cancel = cmd("freeze", 10);
  await change(cancel);
  await change({ id: cancel.id, action: "cancel" });
  assert.equal((await detail()).item.available, "22000000");
  const out = (actor, code) =>
    call(
      actor,
      path + "/export",
      { walletId: host.id, filter: { direction: "credit" }, reason: "Statement export" },
      code,
      "PUT",
    );
  await out("operator", 403);
  assert.equal(
    Buffer.from(await out("admin", 200), "base64")
      .subarray(0, 2)
      .toString(),
    "PK",
  );
  if (sql) {
    const create = { action: "create", kind: "guest", userId: "guest", id: randomUUID() };
    await change(create);
    await change({ ...create, id: randomUUID() }, 409);
    assert.equal((await read("?userId=guest")).items[0].balance, "0");
    for (const operation of [
      "UPDATE LedgerTransfers SET AmountIrr=0 WHERE 1=0",
      "DELETE FROM LedgerTransfers WHERE 1=0",
    ]) {
      assert.throws(
        () => execute(operation),
        (e) => e.stderr.toString().includes("immutable"),
      );
    }
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    assert.throws(() => db.exec("DELETE FROM LedgerTransfers"), /Immutable/);
    assert.throws(() => db.exec("UPDATE LedgerTransfers SET AmountIrr=1"), /Immutable/);
    db.close();
  }
  assert.equal((await read()).balance, all.balance);
  assert.ok(
    (await call("admin", "admin/activity?category=wallet")).items.some((x) => x.action === "wallet.export"),
  );
  console.log(
    "PASS wallet limits, ledger, approval, races, reversal, freeze, export and audit",
    sql ? "SQL" : "SQLite",
  );
});
