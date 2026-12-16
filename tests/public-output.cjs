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
const binary=fs.readFileSync(path.join(dir,"api/Jaman.Api.dll"));
for(const name of ["کارشناس آزمایشی","سارا محمدی","IR850000000000000000001001","owner-demo-","jaman-demo-v3.db","/dev/drafts"]){
  assert(!binary.includes(Buffer.from(name,"utf16le")),name);
}
for(const role of ["admin","host","guest"]){
  const web=role+"-web/jaman/"+role+"-web/";
  assert.match(read(web+"server.js"),/production/);
  assert(files.some(f=>f.replaceAll("\\","/").startsWith(web+".next/static/")&&f.endsWith(".js")));
}
console.log("PASS package contents and public login checks");
