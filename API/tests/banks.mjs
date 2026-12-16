import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
process.env.FinanceDemo = "true";

process.env.Finance__PayoutDelayDays = "0";
await isolated(async ({ call, sql, connection }) => {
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
    execute(`UPDATE HostProfiles SET VerifiedUtc='20200101' WHERE UserId IN ('host','host2');
 INSERT BankAccounts(Id,UserId,ProviderToken,LastFour,VerifiedUtc) VALUES
 (NEWID(),'host','private-provider-1','1001','20220101'),(NEWID(),'host','private-provider-2','1002','20220101'),(NEWID(),'host','private-provider-3','0000',NULL);
 DECLARE @w uniqueidentifier=NEWID();
 INSERT Wallets(Id,Code,Kind,UserId,CreatedUtc) VALUES(@w,'BANK-TEST','host','host','20220101');
 INSERT Settlements(Id,UserId,WalletId,BankAccountId,AmountIrr,Status,RequestKey,CreatedUtc)
 SELECT NEWID(),'host',@w,Id,500000,'pending','bank-pending','20220101' FROM BankAccounts WHERE UserId='host' AND LastFour='0000';`);
  }
  const path = "host/bank-accounts",
    read = () => call("host", path);
  const change = (x, code = 204, actor = "host") =>
    call(actor, path, { revision: 0, confirm: true, ...x }, code, "PUT");
  const iban = "IR850000000000000000001001";
  const add = { action: "add", iban, suffix: "1001" };
  await call("guest", path, undefined, 403);
  await call("admin", path, undefined, 403);
  await change(add, 403, "guest");
  await change({ ...add, confirm: false }, 400);
  await change({ ...add, iban: iban.replace("85", "44") }, 400);
  await change({ ...add, suffix: "0000" }, 400);
  if (sql) await change(add, 503);
  else {
    await change({ ...add, iban: "IR310000000000000000001003", suffix: "1003" }, 400);
    await change({ ...add, iban: iban.replace("85", "۸۵ ") });
    await change(add, 409);
    await change({ ...add, iban: "IR580000000000000000001002", suffix: "1002" });
  }
  const data = await read();
  assert(!/ProviderToken|private-provider|demo-bank-|IR85|IR58/i.test(JSON.stringify(data)));
  const find = async (suffix) => (await read()).accounts.find((b) => b.suffix === suffix);
  const a = await find("1001"),
    b = await find("1002"),
    pending = await find("0000");
  assert(a.verified && b.verified && pending.pending);
  const cmd = (bank, action = "default", currentDefault = null) => ({
    action,
    id: bank.id,
    suffix: bank.suffix,
    revision: bank.revision,
    currentDefault,
  });
  await change(cmd(pending), 409);
  await change(cmd(pending, "archive"), 409);
  await change(cmd(a), 404, "host2");
  await change(cmd(a));
  await change(cmd(b), 409);
  await change(cmd(b, "default", a.id));
  assert((await find("1002")).isDefault);
  assert(!(await find("1001")).isDefault);
  const draft = {
    action: "save",
    step: 8,
    id: randomUUID(),
    revision: 0,
    bankId: a.id,
    fields: { title: "آزمون حساب" },
  };
  await call("host", "host/listings", draft, 200, "PUT");
  await change(cmd(await find("1001"), "archive", b.id), 409);
  await call(
    "host",
    "host/listings",
    { ...draft, revision: 1, action: "delete", confirm: true },
    200,
    "PUT",
  );
  await change(cmd(a, "archive", b.id), 409);
  await change(cmd(await find("1001"), "archive", b.id));
  assert((await find("1001")).archivedUtc);
  assert(!(await call("host", "host/listings")).banks.some((x) => x.id === a.id));
  await call("host", "host/listings", { ...draft, id: randomUUID() }, 400, "PUT");
  if (!sql) {
    await change({ ...add, currentDefault: b.id });
    assert(!(await find("1001")).archivedUtc);
  }
  assert((await read()).history.length >= 3);
  console.log(
    "PASS owner bank privacy, verification, default, isolation, pending payouts, drafts, archive and stale changes",
  );
});
