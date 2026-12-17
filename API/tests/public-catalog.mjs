import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";

await isolated(async ({url,call,sql}) => {
  const anonymous = async (path, status=200) => {
    const r = await fetch(url+path);
    const text = await r.text();
    assert.equal(r.status,status,path+" "+text.slice(0,200));
    if(status===200) return JSON.parse(text);
  };
  if(sql) {
    assert.equal((await anonymous("catalog")).stays.length,0);
    const listing = {city:"رامسر",kind:"ویلا",capacity:4,description:"آزمون",rateIrr:5000000,picture:1};
    const id = await call("host","stays",{...listing,title:"ویلای ساحلی"});
    await call("host","stays",{...listing,title:"اقامتگاه در انتظار تأیید"});
    const {version} = (await call("admin","workspace")).stays.find(s=>s.id===id);
    await call("admin","stays/"+id+"/review",{status:"published",reason:"تأیید",version});
  }
  const catalog = await anonymous("catalog");
  const guest = await call("guest","workspace");
  assert.ok(catalog.stays.length);
  assert.deepEqual(catalog.stays.map(x=>x.id),guest.stays.map(x=>x.id));
  assert.equal(catalog.bookings,undefined);
  for(const s of catalog.stays) {
    assert.equal(s.status,"published");
    assert.equal(s.owner,undefined);
    assert.equal(s.reason,undefined);
    assert.ok(!s.details?.address && !s.details?.latitude && !s.details?.longitude);
  }
  const hidden = (await call("admin","workspace")).stays.find(s=>s.status!=="published");
  assert.ok(hidden);
  await anonymous("catalog/listing-photo?stayId="+hidden.id+"&index=0",404);
  const stay = catalog.stays[0];
  const shift = n=>new Date(Date.parse(catalog.today)+86400000*n).toISOString().slice(0,10);
  const busy = await anonymous("catalog/stay-calendar?stayId="+stay.id+"&guests=1&start="+catalog.today);
  const offset = Array.from({length:60},(_,i)=>i).find(i=>!busy.includes(shift(i)));
  const selection = "arrival="+shift(offset)+"&departure="+shift(offset+1)+"&guests=1";
  assert.ok(!(await anonymous("catalog/unavailable?"+selection)).includes(stay.id));
  const bill = await anonymous("catalog/estimate?stayId="+stay.id+"&"+selection);
  assert.equal(bill.totalIrr,bill.charges[0].rateIrr);
  assert.ok(bill.totalIrr>0);
  await anonymous("catalog/conditions?stayId="+stay.id);
  await anonymous("catalog/estimate?stayId="+hidden.id+"&"+selection,404);
  assert.equal((await fetch(url+"bookings",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})).status,401);
  console.log("PASS anonymous stays, dates, prices, privacy and booking authorization");
});
