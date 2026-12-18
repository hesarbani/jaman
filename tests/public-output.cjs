const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const dir=path.resolve(process.argv[2]);
const read=f=>fs.readFileSync(path.join(dir,f),"utf8");
const files=fs.readdirSync(dir,{recursive:true});
for(const f of files) {
  const name=f.replaceAll("\\","/");
  assert(!/(^|\/)\.env(\.|$)|\.(bak|db|mdf|ldf|pfx|keystore|jks|log|pdb)$|appsettings\.Development\.json$/i.test(name),name);
  if(!name.includes("/node_modules/") && /\.(js|html|sql)$/.test(name)){
    const content=read(f).replace(/\\u([0-9a-f]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
    assert.doesNotMatch(content,/ورود آزمایشی|نام کاربری آزمایشی|این حساب رمز عبور ندارد|حساب آزمایشی دوم|ساخت حساب آزمایشی|کد محیط آزمایشی|پرداخت موفق آزمایشی|شبای ساختگی|IR850000000000000000001001|IR580000000000000000001002|سینا احمدی|سارا محمدی|کارشناس آزمایشی|نمونه طرح جامان|کلید ورود|تست ورود/,name);
  }
}
assert.match(read("database.sql"),/__EFMigrationsHistory/);
assert.doesNotMatch(read("database.sql"),/JamanDemo|LocalDB|JamanCheck_|owner-demo-/i);
assert.match(read("api/web.config"),/Jaman.Api.dll/);
assert.match(read("api/web.config"),/name="JamanPanelConfig" value="true"/);
assert.doesNotMatch(read("api/web.config"),/JamanLocalPublic/);
const settings = JSON.parse(read("api/appsettings.Production.json"));
assert.equal(settings.Finance.PayoutDelayDays,7);
assert.equal(settings.Finance.PayoutApprovalEnabled,true);
assert.equal(settings.Finance.RefundApprovalEnabled,true);
assert.equal(settings.Finance.CommissionEnabled,true);
assert.equal(settings.Campaigns.Enabled,true);
assert.equal(settings.Loyalty.Enabled,true);
assert(!settings.Otp && !settings.PanelLogin && !settings.Accounts && !settings.Payments.MerchantId);
assert.match(read("database.sql"),/PanelPasswordHash/);
const binary=fs.readFileSync(path.join(dir,"api/Jaman.Api.dll"));
for(const name of ["کارشناس آزمایشی","سارا محمدی","IR850000000000000000001001","owner-demo-","jaman-demo-v3.db","/dev/drafts"]){
  assert(!binary.includes(Buffer.from(name,"utf16le")),name);
}
for(const role of ["admin","host","guest"]){
  const port = {guest:3000,host:3001,admin:3002}[role];
  const config = read(role+"-web/web.config");
  assert(config.includes('modules="iisnode"'));
  assert(config.includes('type="Rewrite" url="server.js" appendQueryString="true"'));
  assert(config.includes('devErrorsEnabled="false"'));
  assert.doesNotMatch(config, /httpPlatform|127\.0\.0\.1:300[012]/i);
  const launcher = read(role+"-web/server.js");
  assert(launcher.includes('process.env.PORT || "'+port+'"'));
  assert(launcher.includes('server.listen(endpoint)'));
  const web=role+"-web/";
  assert.doesNotMatch(launcher,/next\/dist\/bin\/next/);
  assert(!fs.existsSync(path.join(dir,web,"jaman")));
  assert(!fs.existsSync(path.join(dir,web,"next-standalone.cjs")));
  assert.notEqual(JSON.parse(read(web+".next/required-server-files.json")).config.output,"standalone");
  assert(read(web+".next/BUILD_ID").trim());
  assert.equal(JSON.parse(read(web+"node_modules/next/package.json")).name,"next");
  assert(files.some(f=>f.replaceAll("\\","/").startsWith(web+".next/static/")&&f.endsWith(".js")));
}
console.log("PASS package contents and public login checks");
