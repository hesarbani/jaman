import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";

await isolated(async ({call,url,credentials})=>{
  const path="guest/settings";
  const put=(body,status=200)=>call("guest",path,body,status,"PUT");
  await call("host",path,undefined,403);
  const a=await call("guest",path),b=await call("guest2",path);
  assert.equal(a.travel.guests,2);
  assert(!JSON.stringify(a).includes("tokenHash"));
  const travel={...a.travel,guests:4,style:"family",pace:"slow",personalize:false};
  for(const bad of [{guests:0},{guests:101},{style:"bad"},{pace:"bad"}])
    await put({action:"travel",travel:{...travel,...bad}},400);
  const saved=await put({action:"travel",travel});
  assert.deepEqual(saved.travel,{...travel,revision:1});
  assert.deepEqual((await call("guest","workspace")).travel,saved.travel);
  await put({action:"travel",travel},409);
  await call("guest","notifications",{action:"preferences",offers:true},200,"PUT");
  assert.equal((await call("guest",path)).offers,true);
  assert.deepEqual(await call("guest2",path),b);
  for(const sessionId of [a.sessions[0].id,b.sessions[0].id])
    await put({action:"revoke",sessionId},404);
  const other=(tag)=>fetch(url+path,{headers:{Authorization:"Bearer "+(credentials.get("guest")??"guest"),"X-Jaman-Demo":tag}});
  const tags=[randomUUID(),randomUUID(),randomUUID()];
  for(const tag of tags)assert.equal((await other(tag)).status,200);
  const target=(await (await other(tags[0])).json()).sessions.find(x=>x.current);
  const after=await put({action:"revoke",sessionId:target.id});
  assert.equal(after.sessions.length,3);
  assert.equal((await other(tags[0])).status,401);
  const rest=await put({action:"others",sessionId:after.sessions.find(x=>!x.current).id});
  assert.equal(rest.sessions.length,1);
  assert(rest.sessions[0].current);
  assert.equal((await other(tags[1])).status,401);
  assert.equal((await call("guest2",path)).sessions.length,1);
  console.log("PASS guest settings, version, offers, isolation, session revocation");
});
