import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {resolve} from "node:path";
import {tmpdir} from "node:os";
import {mkdtempSync,readFileSync} from "node:fs";

const cwd=mkdtempSync(resolve(tmpdir(),"jaman-startup-"));
const clean=Object.fromEntries(Object.entries(process.env).filter(([name])=>
  !/^(accounts|identity|connectionstrings|weborigins|hostverification|otp|payments|sqldemo|localdemo|booking|aspnetcore|dotnet_environment)/i.test(name)));
const config={
  ConnectionStrings__Jaman:"Server=db.invalid;Database=StartupChecks;Integrated Security=true;Encrypt=true",
  HostVerification__HashKey:"b".repeat(32),
  Otp__Endpoint:"https://sms.invalid/send",
  Otp__ApiKey:"test-only",
  Otp__HashKey:"a".repeat(32),
  Identity__Authority:"https://identity.invalid",
  Identity__Audience:"app",
  Identity__AdminAudience:"manager",
  Accounts__0__Id:"application-test",
  Accounts__0__Name:"Test",
  Accounts__0__Role:"host",
  Accounts__0__Subject:"subject",
  Booking__ResponseMinutes:"60"
};
function reject(overrides,reason){
  const job=spawnSync("dotnet",[resolve("src/Jaman.Api/bin/Release/net10.0/Jaman.Api.dll")],{
    cwd,env:{...clean,...config,...overrides,ASPNETCORE_URLS:"http://127.0.0.1:0",ASPNETCORE_ENVIRONMENT:overrides.ASPNETCORE_ENVIRONMENT??"Production"},
    windowsHide:true,encoding:"utf8",timeout:10000
  });
  assert.ifError(job.error);
  assert.notEqual(job.status,0);
  assert.match(job.stderr+job.stdout,reason);
}
reject({ConnectionStrings__Jaman:""},/ConnectionStrings__Jaman/);
reject({LocalDemo:"true"},/LocalDemo is development only/);
reject({Identity__Authority:""},/Configure Identity/);
reject({Identity__Authority:"",AllowUnconfiguredHealthChecks:"true"},/Configure Identity/);
reject({Identity__Authority:"http:\/\/identity.invalid"},/HTTPS issuer/);
reject({Identity__AdminAudience:"app"},/distinct audiences/);
reject({Accounts__0__KeyHash:"test"},/unique subjects/);
reject({Booking__ResponseMinutes:"0"},/Booking:ResponseMinutes/);
reject({WebOrigins__0:"*"},/WebOrigins/);
for (const suffix of ["Encrypt=false", "TrustServerCertificate=true", "Server=(localdb)\\MSSQLLocalDB"])
  reject({ConnectionStrings__Jaman:config.ConnectionStrings__Jaman+";"+suffix},/encrypted SQL Server/);
reject({Otp__TestMode:"true"},/Test providers/);
reject({Payments__Provider:"Simulation"},/Test providers/);
reject({Otp__Endpoint:"http://sms.invalid"},/Otp:Endpoint/);
reject({Otp__HashKey:"short"},/Otp:HashKey/);
reject({Otp__ApiKey:""},/Otp:ApiKey/);
reject({Otp__Provider:"unknown"},/Otp:Provider/);
reject({Otp__Provider:"Kavenegar",Otp__Template:""},/Otp:Template/);
reject({Otp__Provider:"Kavenegar",Otp__Template:"login",Otp__ApiKey:"bad/key"},/Otp:ApiKey/);
reject({Payments__Enabled:"true"},/Payments:Provider/);
reject({HostVerification__HashKey:""},/HostVerification:HashKey/);
reject({HostVerification__HashKey:config.Otp__HashKey},/HostVerification:HashKey/);
reject({ASPNETCORE_ENVIRONMENT:"Development"},/Development is unavailable/);
reject({ASPNETCORE_ENVIRONMENT:"Staging",Otp__TestMode:"true"},/Test providers/);
for (const name of ["JamanDemo","JamanCheck_01"])
  reject({ConnectionStrings__Jaman:config.ConnectionStrings__Jaman+";Database="+name},/encrypted SQL Server/);
for (const flag of ["FinanceDemo","RefundDemo","PayoutDemo","ReconciliationDemo","ReviewDemo","CampaignDemo","DisputeDemo","SqlDemo"])
  reject({[flag]:"true"},/Test providers/);
reject({JamanLocalPublic:"true"},/IISLocalPublic requires/);
const preset = JSON.parse(readFileSync("src/Jaman.Api/appsettings.Production.json","utf8")).ConnectionStrings.Jaman;
const local = "Server=lpc:localhost;Database=Jaman;Integrated Security=True;Encrypt=True;TrustServerCertificate=True;";
const check = {JamanLocalSql:"true",HostVerification__HashKey:""};
// Stop at the next validation step, before opening a database.
reject({...check, ConnectionStrings__Jaman:preset},/HostVerification:HashKey/);
reject({...check, ConnectionStrings__Jaman:local},process.platform==="win32"?/HostVerification:HashKey/:/encrypted SQL Server/);
reject({...check, JamanLocalSql:"false", ConnectionStrings__Jaman:local},/encrypted SQL Server/);
for (const connection of [local+"Failover Partner=other;",local+"Server=tcp:localhost;",
  local+"Database=Other;",local+"Integrated Security=False;",local+"Encrypt=False;",
  local.replace("lpc:localhost","localhost"),local.replace("lpc:localhost","db.example.com")])
  reject({...check, ConnectionStrings__Jaman:connection},/encrypted SQL Server/);
console.log("PASS: production configuration, encrypted local preset and network isolation");
