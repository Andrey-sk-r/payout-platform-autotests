async page=>{
 if (!/^\/approvals\/[0-9a-f-]{36}\/review$/.test(new URL(page.url()).pathname)) throw new Error("Open the review page of a disposable submitted batch in the dedicated STAGE browser first.");

 const app="https://payout.preprod.olympusmobile.co.za";
 const api="<PLATFORM_API_BASE_URL>";
 const otp="/v1/payout-platform/batch/otp/request",approve="/v1/payout-platform/batch/approve";
 const marker="QAVALIDATION".repeat(34);
 const seen=[];
 if(new URL(page.url()).origin!==app||await page.evaluate(()=>!!navigator.serviceWorker?.controller)) return {guardReady:false};
 const mock=async route=>{
  const req=route.request();const u=new URL(req.url());const m=req.method();
  if(["GET","HEAD","OPTIONS"].includes(m)) {await route.continue();return;}
  const item={path:u.pathname,method:m};seen.push(item);if(u.origin===api&&u.pathname===approve){const data=req.postDataJSON();Object.assign(item,{forcePresent:Object.hasOwn(data,"force_approve"),force:data.force_approve??null,smsLength:String(data.phone_otp??"").length,emailLength:String(data.email_otp??"").length});await new Promise(r=>setTimeout(r,1200));}
  if (u.origin!==api||m!=="POST"||![otp,approve].includes(u.pathname)){await route.abort("blockedbyclient");return;}
  const cors={"access-control-allow-origin":app,"access-control-allow-credentials":"true","cache-control":"no-store"};
  if(u.pathname===otp){await route.fulfill({status:200,headers:cors,json:{result:{expires_at:new Date(Date.now()+360000).toISOString(),expires_in:360,ttl:360}}});return;}
  await route.fulfill({status:400,headers:cors,json:{title:"Invalid OTP",detail:marker,code:"invalid_value"}});
 };
 await page.route("**/*",mock);
 const review=page.url(),v=page.viewportSize(), d=page.getByRole("dialog").first(),o={};
 try{
  await page.setViewportSize({width:390,height:844});await page.getByRole("button",{name:"Approve",exact:true}).first().click({timeout:6000});await d.waitFor({timeout:6000});await d.getByRole("heading",{name:"Approve batch"}).waitFor();
  const sms=d.getByRole("textbox",{name:"SMS code",exact:true}),email=d.getByRole("textbox",{name:"Email code",exact:true}),approveButton=d.getByRole("button",{name:"Approve",exact:true}),force=d.getByRole("button",{name:"Force approve",exact:true}),label=d.getByText("Bypass validation errors",{exact:true});
  o.before=await approveButton.isEnabled();
  await sms.fill("12345",{timeout:4000});await email.fill("12345678",{timeout:4000});o.shortSms=await approveButton.isEnabled();
  await sms.fill("123456",{timeout:4000});await email.fill("1234567",{timeout:4000});o.shortEmail=await approveButton.isEnabled();
  await email.fill("12345678",{timeout:4000});o.both=await approveButton.isEnabled();
  if(!o.both){
    await d.getByRole("button",{name:/get codes/i}).click({timeout:4000});
    o.afterOtp=await approveButton.isEnabled();
  }
  o.lengths=[(await sms.inputValue()).length,(await email.inputValue()).length];
  if(await approveButton.isEnabled()){
    o.normalReady=true;await approveButton.click({timeout:4000});
    await d.getByText(/invalid otp|something went wrong|invalid_value|QAVALIDATION/i).filter({hasNotText:/^Bypass validation errors$/}).first().waitFor({timeout:4500}).catch(()=>{});
    const as=await d.ariaSnapshot({timeout:3500});
    o.errors={long:as.includes(marker),serverError:/Something went wrong/i.test(as),snippet:as.split("\n").filter(l=>/alert |invalid_value|unexpected|failed|wrong|QAVALIDATION/.test(l)).map(l=>l.trim().slice(0,180)).slice(0,10)};
    o.geometry=await d.evaluate(e=>({client:e.clientWidth,scroll:e.scrollWidth,viewport:innerWidth}));
  }
 }catch(e){o.error=String(e.message).split("\n").slice(0,6);}
 finally{if(v)await page.setViewportSize(v);await page.goto(review,{waitUntil:"domcontentloaded"}).catch(()=>{});await page.unroute("**/*",mock);}
 const ok=(!o.error && !o.before && !o.shortSms && !o.shortEmail && o.both && o.errors?.serverError && o.geometry?.scroll===o.geometry?.client && seen.some(x=>x.path===approve&&x.forcePresent===false&&x.smsLength===6&&x.emailLength===8));if(!ok)throw new Error("SO-3968 check failed: "+JSON.stringify({...o,seen}));
 return {...o,seen};
}
