import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.env.FinanceDemo = "true";
process.env.RefundDemo = "true";
process.env.PayoutDemo = "true";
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
    const booking = randomUUID();
    execute(`
DECLARE @id uniqueidentifier='${booking}';
INSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES(@id,'host','villa','Test','test','test',2,30000000,1,'published','',@id);
INSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)
VALUES(@id,'guest',@id,'Villa',DATEADD(day,5,GETUTCDATE()),DATEADD(day,6,GETUTCDATE()),1,20000000,'20221201','confirmed','');
INSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc) VALUES(@id,@id,20000000,'test','payment-key','paid','20221201');
INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc) VALUES(@id,@id,'test','=1+1','capture',20000000,'success','20221201');
INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc) VALUES
(NEWID(),@id,'test','auth1','authorize',20000000,'success','20221201'),
(NEWID(),@id,'test','failed','refund',8000000,'failed','20221201'),
(NEWID(),@id,'test','refund1','refund',1500001,'success','2022-12-01T20:30:00');
UPDATE Payments SET Status='partial' WHERE Id=@id;
INSERT Commissions(Id,BookingId,AmountIrr,RateBps,BaseIrr,CreatedUtc) VALUES(@id,@id,2000000,1000,20000000,'20221201');
INSERT Refunds(Id,PaymentId,BookingId,RequestKey,AmountIrr,Status,CreatedUtc) VALUES(@id,@id,@id,'rq',1000000,'pending','20221201');
INSERT Wallets(Id,Code,Kind,UserId,CreatedUtc) VALUES(@id,'report-wallet','host','host','20220101');
INSERT BankAccounts(Id,UserId,ProviderToken,LastFour,VerifiedUtc) VALUES(@id,'host','private-secret','0042','20220101');
INSERT Settlements(Id,UserId,WalletId,BankAccountId,AmountIrr,Status,RequestKey,CreatedUtc,PaidUtc)
VALUES(@id,'host',@id,@id,7000000,'paid','paid-test','20221130','20221202'),(NEWID(),'host',@id,@id,3000000,'pending','pending-test','20221201',NULL);
`);
  }
  const path = "admin/financial-reports";
  const read = (suffix = "", actor = "admin", code = 200) => call(actor, path + suffix, undefined, code);
  for (const who of ["guest", "host", "operator"]) await read("", who, 403);
  const role = (operation, revision, body) =>
    call(
      "admin",
      "admin/roles",
      { operation, revision, reason: "Assign report viewer", ...body },
      200,
      "PUT",
    );
  await role("create", 0, {
    name: "Report viewer",
    permissions: ["financialreports.read"],
  });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Report viewer").id;
  await role("members", 1, { id: rid, members: ["operator"] });

  const query = sql ? "?from=2022-12-01&to=2022-12-02" : "?view=entries";
  const report = await read(query);
  const { from, to, totals, fingerprint } = report;
  assert(totals.count > 0);
  assert(!JSON.stringify(report).includes("private-secret"));
  assert.equal((await read(query, "operator")).fingerprint, fingerprint);
  assert.equal((await read(query + "&page=2")).fingerprint, fingerprint);
  await read("?from=2020-01-01&to=2021-01-01", "admin", 400);
  await read("?kind=invalid", "admin", 400);
  await read("?page=0", "admin", 400);
  for (const key of [
    "captured",
    "refunded",
    "paid",
    "commission",
    "net",
    "pendingRefund",
    "pendingPayout",
  ]) {
    for (const group of [report.days, report.owners])
      assert.equal(
        group.reduce((sum, g) => sum + BigInt(g.totals[key]), 0n),
        BigInt(totals[key]),
      );
  }
  if (sql) {
    assert.deepEqual(totals, {
      count: 6,
      captured: "20000000",
      refunded: "1500001",
      paid: "7000000",
      net: "11499999",
      commission: "2000000",
      pendingRefund: "1000000",
      pendingPayout: "3000000",
    });
    assert.equal(report.days[0].totals.refunded, "0");
    assert.equal(report.days[1].totals.net, "-8500001");
    assert.equal((await read(query + "&kind=commission")).totals.net, "0");
    assert.equal((await read(query + "&owner=host2")).totals.count, 0);
  } else {
    assert.equal((await read(query + "&owner=demo-payout")).totals.commission, "3000000");
    assert(BigInt(totals.captured) > 0n && BigInt(totals.refunded) > 0n);
  }
  const download = (actor, code, extra = {}) =>
    call(
      actor,
      path + "/export",
      { filter: { from, to }, reason: "Test reporting", fingerprint, mode: "full", ...extra },
      code,
      "PUT",
    );
  await download("operator", 403);
  await download("admin", 400, { reason: " " });
  await download("admin", 409, { fingerprint: "a".repeat(64) });
  for (const mode of ["full", "summary"]) {
    const bytes = Buffer.from(await download("admin", 200, { mode }), "base64");
    assert.equal(bytes.subarray(0, 2).toString(), "PK");
    const { writeFileSync, mkdirSync } = await import("node:fs");
    mkdirSync("../artifacts", { recursive: true });
    const output = "../artifacts/report-" + (sql ? "sql" : "sqlite") + "-" + mode + ".xlsx";
    writeFileSync(output, bytes);
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path $env:JAMAN_REPORT_FILE))
function Read-ReportXml([string]$part) {
  $reader=[IO.StreamReader]::new($zip.GetEntry($part).Open())
  try {return [xml]$reader.ReadToEnd()} finally {$reader.Dispose()}
}
try {
 $sheets=(Read-ReportXml 'xl/workbook.xml').workbook.sheets.sheet
 if($sheets.Count -ne [int]$env:JAMAN_REPORT_SHEETS){throw 'Sheet count mismatch'}
 $summary=(Read-ReportXml 'xl/worksheets/sheet1.xml').worksheet.sheetData.row
 $daily=(Read-ReportXml 'xl/worksheets/sheet2.xml').worksheet.sheetData.row
 if($summary[5].c[1].v -ne $env:JAMAN_REPORT_NET){throw 'Wrong total'}
 [decimal]$cash=0
 foreach($row in ($daily|Select-Object -Skip 1)){$cash+=[decimal]$row.c[5].v}
 if($cash -ne [decimal]$env:JAMAN_REPORT_NET){throw 'Incorrect daily values'}
 if($sheets.Count -eq 4){
   $lines=Read-ReportXml 'xl/worksheets/sheet4.xml'
   if($lines.GetElementsByTagName('f').Count -ne 0){throw 'Formula in transaction sheet'}
   if($lines.worksheet.sheetData.row.Count -ne ([int]$summary[1].c[1].v+1)){throw 'Missing rows'}
   if($env:JAMAN_REPORT_LITERAL -eq 'yes' -and !$lines.DocumentElement.InnerText.Contains('=1+1')){throw 'Missing literal reference'}
 }
} finally {$zip.Dispose()}`,
      ],
      {
        env: {
          ...process.env,
          JAMAN_REPORT_FILE: output,
          JAMAN_REPORT_SHEETS: mode === "full" ? "4" : "2",
          JAMAN_REPORT_NET: totals.net,
          JAMAN_REPORT_LITERAL: sql ? "yes" : "no",
        },
        windowsHide: true,
      },
    );
  }
  if (sql) {
    execute("UPDATE Settlements SET AmountIrr=3000001 WHERE Status='pending'");
    await download("admin", 409);
  }
  assert(
    (await call("admin", "admin/activity?category=financialreport")).items.some(
      (x) => x.action === "financialreport.export",
    ),
  );
  console.log(
    "PASS reports, roles, net, date, filtering, stale export, Excel, audit",
    sql ? "SQL" : "SQLite",
  );
});
