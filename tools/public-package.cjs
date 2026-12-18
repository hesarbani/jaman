// Produce a new Windows deployment directory without copying the checkout or local app settings.
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const output=path.join(root,"artifacts");
fs.mkdirSync(output,{recursive:true});
const dest=fs.mkdtempSync(path.join(output,"Jaman-Public-"));
const env={...process.env,NEXT_PUBLIC_JAMAN_FIXTURES:"0",NEXT_TELEMETRY_DISABLED:"1"};
const join=path.join;
function run(cmd,args,cwd=root,extra={}) {
  execFileSync(cmd,args,{cwd,env:{...env,...extra},stdio:"inherit",windowsHide:true});
}
const api=join(dest,"api");
const sql=join(dest,"database.sql");
run("dotnet",["publish","API/src/Jaman.Api","-c","Release","--no-restore","-p:PublishProfile=IIS","-p:DebugType=None","-p:DebugSymbols=false","-o",api]);
run("dotnet",["ef","migrations","script","--idempotent","--no-build","--project","src/Jaman.Infrastructure","--startup-project","src/Jaman.Api","--output",sql],join(root,"API"),{ASPNETCORE_ENVIRONMENT:"Development",DOTNET_ENVIRONMENT:"Development"});
fs.copyFileSync(join(root,"Documentation","PUBLIC.md"),join(dest,"README.md"));
fs.copyFileSync(join(root,"Documentation","PANEL-LOGIN.md"),join(dest,"PANEL-LOGIN.md"));
fs.copyFileSync(join(root,"tools","New-JamanLoginSettings.ps1"),join(dest,"New-JamanLoginSettings.ps1"));
for (const name of ["Jaman-Upgrade-v1.0.8.sql","Jaman-Runtime-v1.0.8.sql","Jaman-Upgrade-v1.0.9.sql","Jaman-Upgrade-v1.0.10.sql","Jaman-Upgrade-v1.0.11.sql","Jaman-SMS.xlsx"])
  fs.copyFileSync(join(output,name),join(dest,name));
const { packagePortal } = require("./iis-web.cjs");
for (const role of ["admin", "host", "guest"]) {
  packagePortal(role, dest, {build: !process.argv.includes("--built-web"), env});
}
run(process.execPath,["tests/public-output.cjs",dest]);
run("tar.exe",["-a","-cf",dest+".zip","-C",dest,"."]);
console.log("Verified package",dest+".zip");
