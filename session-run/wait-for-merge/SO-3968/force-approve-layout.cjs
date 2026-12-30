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
  seen.push({path:u.pathname,method:m});
  if (u.origin!==api||m!=="POST"||![otp,approve].includes(u.pathname)){await route.abort("blockedbyclient");return;}
  const cors={"access-control-allow-origin":app,"access-control-allow-credentials":"true","cache-control":"no-store"};
  if(u.pathname===otp){await route.fulfill({status:200,headers:cors,json:{result:{status:"sent",delivery:{email:"q***@example.invalid",phone:"+27******00",expiresInSeconds:360}}}});return;}
  const data=req.postDataJSON(); Object.assign(seen.at(-1),{force:data.force_approve??null,smsLength:String(data.phone_otp??"").length,emailLength:String(data.email_otp??"").length});await new Promise(r=>setTimeout(r,7000)); await route.fulfill({status:200,headers:cors,json:{result:{approve_status:"error",validation_errors:[{line_uuid:"00000000-0000-4000-8000-000000003968",beneficiary_name:"QABENEFICIARY".repeat(12),error_message:marker}]}}});
 };
 await page.route("**/*",mock);
 const review=page.url(),v=page.viewportSize(),d=page.getByRole("dialog").first(),o={};
 const label=d.getByText("Bypass validation errors",{exact:true});

 const diag=()=>d.evaluate((e,m)=>{
  const get=x=>[...e.querySelectorAll("button")].find(b=>b.textContent.trim()===x);
  const btns=[...e.querySelectorAll("button")];const cancel=get("Cancel");
  const go=btns.find(b=>/^(Force approve|Approve|Approving[.…]*)$/i.test(b.innerText.trim())) || (cancel?.nextElementSibling?.tagName==="BUTTON"?cancel.nextElementSibling:null);
  const switchInput=e.querySelector('[role="switch"]');
  const rr=x=>x?.getBoundingClientRect();
  const isDisabled=x=>x?!!(x.disabled||x.getAttribute("aria-disabled")==="true"||x.hasAttribute("data-disabled")):null;
  const it=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
  let text=null,n;while(n=it.nextNode()){if(n.textContent.includes(m)){text=n;break;}}
  let rects=[]; if(text){const r=document.createRange();r.selectNodeContents(text);rects=[...r.getClientRects()];}
  const bounds=rr(e);
  return {viewport:innerWidth,width:e.clientWidth,scroll:e.scrollWidth,sameFooterRow:!!go&&!!cancel&&Math.abs(rr(go).top-rr(cancel).top)<2,goLabel:go?.innerText.trim()||null,goW:go?Math.round(rr(go).width):null,goDisabled:isDisabled(go),cancelDisabled:isDisabled(cancel),switchDisabled:isDisabled(switchInput),goIcons:go?.querySelectorAll("svg").length??null,long:!!text,lines:rects.length,inside:rects.length>0&&rects.every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1)};
 },marker);
 try{
   await page.setViewportSize({width:1440,height:900});await page.getByRole("button",{name:"Approve",exact:true}).first().click({timeout:6500});await d.waitFor({timeout:6500});o.desktopStart=await diag();
   await page.setViewportSize({width:390,height:844});
   const get=d.getByRole("button",{name:/get codes/i});await get.click({timeout:4500});
   const codes=d.getByText(/codes sent.*expires in|use the codes.*expires in/i);
   o.countdown=await codes.first().waitFor({timeout:4500}).then(()=>true,()=>false);
   const snapshot=await d.ariaSnapshot({timeout:3500});
   o.otpMessages=snapshot.split("\n").filter(l=>/expires|codes sent|something went wrong|unexpected error/i.test(l)).slice(0,10);
   const submit=d.getByRole("button",{name:"Approve",exact:true});
   o.disabledAfterRequest=await submit.isDisabled();
   const sms=d.getByRole("textbox",{name:"SMS code",exact:true}),email=d.getByRole("textbox",{name:"Email code",exact:true});
   await sms.fill("123456",{timeout:4000});await email.fill("12345678",{timeout:4000});
   await label.click({timeout:4000});

   o.readyMobile=await diag();await page.setViewportSize({width:1440,height:900});o.readyDesktop=await diag();
   await d.getByRole("button",{name:"Force approve",exact:true}).click({timeout:4500});
   for(let i=0;i<20&&!seen.some(x=>x.path===approve);i++) await new Promise(r=>setTimeout(r,50));
   await page.waitForFunction(()=>{const d=document.querySelector('[role="dialog"]');const b=[...(d?.querySelectorAll("button")||[])].find(b=>b.textContent.trim()==="Cancel");return !!b&&(b.disabled||b.getAttribute("aria-disabled")==="true");},null,{timeout:2000}).catch(()=>{});
   o.pendingDesktop=await diag();await page.setViewportSize({width:390,height:844});o.pendingMobile=await diag();
   const alert=d.getByText("Validation errors",{exact:true});o.alert=await alert.waitFor({timeout:6500}).then(()=>true,()=>false);
   o.errorUi=(await d.ariaSnapshot({timeout:3500})).split("\n").filter(l=>/Validation errors|QAVALIDATION|Something went wrong|unexpected error/i.test(l)).map(l=>l.trim().slice(0,95)).slice(0,10);
   o.switchReset=await d.getByRole('switch').evaluate(x=>!x.checked);o.mobileAfter=await diag();await page.setViewportSize({width:1440,height:900});o.desktopAfter=await diag();
 }catch(e){o.error=String(e.message).split("\n").slice(0,6);}
 finally{if(v)await page.setViewportSize(v);await page.goto(review,{waitUntil:"domcontentloaded"}).catch(()=>{});await page.unroute("**/*",mock);}
 const ok=(!o.error && o.countdown && o.disabledAfterRequest && o.alert && o.switchReset && o.desktopStart?.width===480 && ["Desktop","Mobile"].every(k=>{const r=o["ready"+k],p=o["pending"+k];return r?.sameFooterRow&&p?.sameFooterRow&&r.goW===p.goW&&p.goIcons>r.goIcons&&p.goDisabled&&p.cancelDisabled&&p.switchDisabled;}) && [o.mobileAfter,o.desktopAfter].every(x=>x?.long&&x.inside&&x.lines>1&&x.scroll===x.width) && seen.some(x=>x.path===approve&&x.force===true&&x.smsLength===6&&x.emailLength===8));if(!ok)throw new Error("SO-3968 check failed: "+JSON.stringify({...o,seen}));
 return {...o,seen};
}
