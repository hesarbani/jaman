// Produce a new Windows deployment directory without copying the checkout or local app settings.
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const output=path.join(root,"artifacts");
fs.mkdirSync(output,{recursive:true});
const dest=fs.mkdtempSync(path.join(output,"Jaman-Public-"));
const env={...process.env,JAMAN_STANDALONE:"1",NEXT_PUBLIC_JAMAN_FIXTURES:"0",NEXT_TELEMETRY_DISABLED:"1"};
const join=path.join;
function run(cmd,args,cwd=root,extra={}) {
  execFileSync(cmd,args,{cwd,env:{...env,...extra},stdio:"inherit",windowsHide:true});
}
const api=join(dest,"api");
const sql=join(dest,"database.sql");
run("dotnet",["publish","API/src/Jaman.Api","-c","Release","--no-restore","-p:PublishProfile=IIS","-p:DebugType=None","-p:DebugSymbols=false","-o",api]);
run("dotnet",["ef","migrations","script","--idempotent","--no-build","--project","src/Jaman.Infrastructure","--startup-project","src/Jaman.Api","--output",sql],join(root,"API"),{ASPNETCORE_ENVIRONMENT:"Development",DOTNET_ENVIRONMENT:"Development"});
fs.copyFileSync(join(root,"Documentation","PUBLIC.md"),join(dest,"README.md"));
for(const role of ["admin","host","guest"]) {
  const name=role+"-web";
  const cwd=join(root,"jaman",name);
  if(!process.argv.includes("--built-web"))
    run(process.execPath,[require.resolve("next/dist/bin/next",{paths:[cwd]}),"build","--webpack"],cwd);
  const target=join(dest,name);
  const app=join(target,"jaman",name);
  const copy=(from,to)=>fs.cpSync(from,to,{recursive:true,dereference:true,filter:f=>!/^\.env(?:\.|$)/i.test(path.basename(f))});
  copy(join(cwd,".next","standalone"),target);
  for (const file of ["web.config","server.js"]) fs.copyFileSync(join(cwd,file),join(target,file));
  copy(join(cwd,".next","static"),join(app,".next","static"));
  if(fs.existsSync(join(cwd,"public")))copy(join(cwd,"public"),join(app,"public"));
  fs.accessSync(join(app,"server.js"));
  if(fs.readFileSync(join(cwd,".next","BUILD_ID"),"utf8")!==fs.readFileSync(join(app,".next","BUILD_ID"),"utf8"))
    throw Error("Stale standalone build: "+name);
}
run(process.execPath,["tests/public-output.cjs",dest]);
run("tar.exe",["-a","-cf",dest+".zip","-C",dest,"."]);
console.log("Verified package",dest+".zip");
