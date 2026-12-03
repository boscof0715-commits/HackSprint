// Sameway client. The board lives on the server (/api/state); this file renders it and sends actions.
const EVENT={name:"HackSprint",venue:"UCL, Gower Street",contact:"Sam, organiser desk",ends:"23:30"};
const MEETS=["Main doors, by the registration desk","Side exit on Gordon Street","Pick-up bay outside the main doors"];
const ONWARD=["I finish at the station","Northern line, northbound","Northern line, southbound","Victoria line, northbound","Victoria line, southbound","Piccadilly line","Overground or rail"];
const TYPE={station:{label:"Station group",verb:"Walk to the station together"},walk:{label:"Walking group",verb:"Walk the whole way together"},ride:{label:"Shared ride",verb:"Split one car"}};
const IC={
  station:'<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9 21l1.5-4M15 21l-1.5-4M9.5 14h.01M14.5 14h.01"/>',
  walk:'<circle cx="13" cy="4.5" r="2"/><path d="M10 21l2-6-2.5-2.5L11 8l3.5 3 3 1M8 13l1.5-4.5M13.5 15.5L16 21"/>',
  ride:'<path d="M4 16v-3l2-5h12l2 5v3M4 16h16M5 16v2M19 16v2M7.5 13h.01M16.5 13h.01"/>',
  shield:'<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>'
};
const ic=n=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const MIN=60000;
let OFF=0;
const now=()=>Date.now()+OFF;
const hhmm=t=>new Date(t).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
const mins=t=>Math.max(0,Math.round((t-now())/MIN));
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
let UID=ls.get("convoy-uid");
if(!UID){UID=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,"0")).join("");ls.set("convoy-uid",UID)}

const S={
  tab:"board",filter:"all",stepOnly:false,sheet:null,openId:null,pending:null,toast:"",
  me:{name:"",contact:"",onward:ONWARD[0],pass:false,ticket:"",passAt:0,photoAt:0,pendingId:null},
  photo:ls.get("convoy-photo")||"",photoDraft:"",okey:"",org:null,
  deps:[],loaded:false,live:false,
  draft:{type:"station",to:"",inMin:"15",meet:MEETS[0],stepfree:false,fare:"",shot:""},authFor:null,code:"",pname:"",codeErr:"",rkey:"",viaQR:false,manual:false,ticketDraft:""
};
try{const s=JSON.parse(ls.get("convoy-me")||"null");if(s){S.me.contact=s.contact||"";if(ONWARD.includes(s.onward))S.me.onward=s.onward}}catch(e){}
// The venue QR code carries the check-in code in its link. Read it once, remember it, and tidy the address bar.
try{const qv=new URLSearchParams(location.search).get("v");
  if(qv){S.code=qv.toUpperCase().slice(0,20);S.viaQR=true;ls.set("convoy-venue",S.code);history.replaceState(null,"",location.pathname)}
  else{const sv=ls.get("convoy-venue");if(sv){S.code=sv;S.viaQR=true}}}catch(e){}
const save=()=>ls.set("convoy-me",JSON.stringify({contact:S.me.contact,onward:S.me.onward}));

// ---- server sync ----
let seq=0,applied=0,polling=false,declAck=false;
const photoCache={};
// Photos are fetched one by one, and only for people the server says you may see.
function photoOf(k,ver){
  if(!ver)return "";
  const key=k+":"+ver,c=photoCache[key];
  if(c===undefined){photoCache[key]="";api("getphoto",{k}).then(v=>{if(v.photo&&/^data:image\/jpeg;base64,/.test(v.photo)){photoCache[key]=v.photo;render()}else delete photoCache[key]})}
  return c||"";
}
const avatar=(m,big)=>{const p=m.me?S.photo:photoOf(m.k,m.ph);
  return p?`<img class="av${big?" big":""}" src="${esc(p)}" alt="">`:`<div class="av${big?" big":""}"${m.me?' style="background:var(--amber);color:#201503"':""}>${esc((m.n||"?")[0].toUpperCase())}</div>`};
const shotCache={};
function shotOf(d){
  if(!d.hasShot||!S.me.pass)return "";
  const c=shotCache[d.id];
  if(c===undefined){shotCache[d.id]="";api("getshot",{id:d.id}).then(v=>{if(v.shot&&/^data:image\/jpeg;base64,/.test(v.shot)){shotCache[d.id]=v.shot;render()}else delete shotCache[d.id]})}
  return c||"";
}
const ticketCache={};
function ticketOf(r){
  if(!r.tk)return "";
  const c=ticketCache[r.k];
  if(c===undefined){ticketCache[r.k]="";api("getticket",{k:r.k}).then(v=>{if(v.ticket&&/^data:image\/jpeg;base64,/.test(v.ticket)){ticketCache[r.k]=v.ticket;render()}else delete ticketCache[r.k]})}
  return c||"";
}
const gbp=n=>"£"+Number(n).toFixed(2);
// The fare block shown to riders: the leader's screenshot, the quoted price and what each person pays.
function fareHTML(d,extra=0){
  const img=shotOf(d),n=Math.max(2,d.joined+extra);
  return `<div class="fare">${img?`<img class="shot" src="${esc(img)}" alt="Leader's screenshot of the Uber price">`:`<div class="shot empty">${S.me.pass?"Loading the leader's screenshot":"Activate your pass to see the leader's Uber screenshot"}</div>`}
    <dl class="kv"><dt>Uber price</dt><dd>${gbp(d.fare)}, from the leader's screenshot</dd><dt>Your share</dt><dd>${gbp(d.fare/n)} each with ${n} riders</dd></dl></div>`;
}
async function shrink(file,max=360,q=0.72){
  const url=URL.createObjectURL(file);
  try{const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
    const k=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement("canvas");
    c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
    return c.toDataURL("image/jpeg",q)}finally{URL.revokeObjectURL(url)}
}
function apply(v,n){
  if(!v||!v.deps||n<applied)return;
  applied=n;OFF=v.now-Date.now();const prevDeps=S.deps;S.deps=v.deps;const had=S.me.pendingId,wasMine=prevDeps.some(d=>d.mine);
  S.me.pass=v.me.pass;S.me.name=v.me.name;S.me.ticket=v.me.ticket;S.me.passAt=v.me.passAt;S.me.photoAt=v.me.photoAt;S.me.pendingId=v.me.pendingId;S.me.via=v.me.via;
  if(had&&!S.me.pendingId&&!v.me.declined){
    if(S.deps.some(d=>d.mine)&&!wasMine){toast("You're in. The group leader accepted you.");S.tab="group"}
    else if(!wasMine)toast("That departure is no longer available.");
  }
  if(v.me.declined&&!declAck){declAck=true;toast(v.me.declined+": the leader did not accept your request. Nobody else was told.");api("ackdecline").then(()=>{declAck=false})}
  S.loaded=true;S.live=true;
}
async function api(op,data={}){
  const n=++seq;
  try{
    const r=await fetch("/api/state",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({op,uid:UID,...data})});
    const v=await r.json();apply(v,n);return v;
  }catch(e){S.live=false;toast("Can't reach the board. Check your connection.");return {ok:false,err:"net"}}
}
async function poll(){
  if(document.hidden||polling)return;
  polling=true;const n=++seq;
  if(S.tab==="org"&&S.okey)api("admin",{key:S.okey}).then(v=>{if(v.admin)S.org=v.admin});
  try{const r=await fetch("/api/state",{headers:{"x-convoy-uid":UID},cache:"no-store"});apply(await r.json(),n)}catch(e){S.live=false}
  polling=false;
  const a=document.activeElement;if(a&&a.tagName==="SELECT")return;
  render();
}
const ERR={full:"That group just filled up.",gone:"That departure has already left.",busy:"The board is busy. Try again in a moment.",empty:"Add a station or destination first.",badkey:"That organiser key is not right.",fare:"Enter the Uber price in pounds, for example 28.50.",shot:"Add a screenshot of the Uber price first.",declined:"This group did not accept your request earlier.",notleader:"Only the group leader can do that.",badphoto:"That photo did not work. Try taking it again.",few:"Groups set off with three or more people, or as a pair when both agree."};

const D=id=>S.deps.find(d=>d.id===id);
const mine=()=>S.deps.find(d=>d.mine);
const meIn=d=>d&&d.members&&d.members.find(m=>m.me);
const title=d=>d.type==="station"?d.to:d.type==="walk"?"Walk to "+d.to:"Shared ride to "+d.to;
const full=d=>d.cap&&d.joined>=d.cap;
const fareEach=(d,extra=0)=>(d.fare/Math.max(2,d.joined+extra)).toFixed(2);
let toastT;
function toast(m){S.toast=m;clearTimeout(toastT);toastT=setTimeout(()=>{S.toast="";render()},3600)}

function tags(d){
  let h=`<span class="tag">${TYPE[d.type].label}</span>`;
  if(d.stepfree)h+=`<span class="tag ok">Step-free</span>`;
  if(d.cap)h+=`<span class="tag am">${d.joined} of ${d.cap} seats</span>`;
  if(d.need&&!d.started)h+=`<span class="tag">Needs ${d.need} more</span>`;
  if(d.requested)h+=`<span class="tag am">Request pending</span>`;
  return h;
}
function rowHTML(d){
  const m=mins(d.at);
  return `<button class="row${d.mine?" mine":""}" data-act="open" data-id="${esc(d.id)}">
    <div class="t"><b>${hhmm(d.at)}</b><span>${m?"in "+m+" min":"leaving now"}</span></div>
    <div><div class="dest">${ic(d.type)}${esc(title(d))}</div><div class="meet">Meet: ${esc(d.meet)}</div><div class="chips">${tags(d)}${d.mine?'<span class="tag ok">You are in</span>':""}</div></div>
    <div class="cnt"><b>${d.joined}</b><span>joined</span><span class="here">${d.here} here</span></div>
  </button>`;
}
function boardView(){
  if(!S.loaded)return `<div class="lead"><h2>Leaving ${EVENT.name}</h2></div><div class="card"><p>${S.failed?"Can't reach the board. Check your connection, it retries on its own.":"Loading the live board."}</p></div>`;
  const list=S.deps.filter(d=>!d.started&&(S.filter==="all"||d.type===S.filter)&&(!S.stepOnly||d.stepfree)).sort((a,b)=>a.at-b.at);
  const f=(k,l)=>`<button class="chip" data-act="filter" data-v="${k}" aria-pressed="${S.filter===k}">${l}</button>`;
  return `<div class="lead"><h2>Leaving ${EVENT.name}</h2><span>${S.deps.reduce((n,d)=>n+d.joined,0)} people in groups</span></div>
  <div class="chips">${f("all","All")}${f("station","Stations")}${f("walk","Walking")}${f("ride","Shared rides")}
    <button class="chip" data-act="step" aria-pressed="${S.stepOnly}">Step-free only</button></div>
  <div class="board">${list.map(rowHTML).join("")||(S.deps.some(d=>!d.started)?'<div class="card"><p>No departures match these filters.</p></div>':'<div class="card"><h3>No groups yet</h3><p>Be the first. Start a departure, pick a time and a meeting point, and others can ask to join you.</p></div>')}</div>
  <button class="dashed" data-act="create">+ Start a departure</button>
  <p style="margin:0;color:var(--muted);font-size:12.5px">Every group is private. The board shows headcounts only, and the group leader approves each person who asks to join.</p>`;
}
function memberRow(m,d){
  if(m.me)return `<div class="mem">${avatar(m)}<div><b>${esc(m.n)}</b><small>You${m.leader?", group leader":""}</small></div><span class="st${m.here?" here":""}">${m.here?"At meeting point":"Joined"}</span></div>`;
  return `<div class="mem">${avatar(m)}
    <div><b>${esc(m.n)}</b><small>${m.leader?"Group leader. ":""}${d.type==="station"?esc(m.onward):"Attendee pass checked"}</small></div>
    <div style="display:flex;gap:8px;align-items:center"><span class="st${m.here?" here":""}">${m.here?"At meeting point":"Joined"}</span>${m.blocked?'<span class="tag" style="color:var(--alert)">Blocked</span>':`<button class="link" data-act="block" data-k="${esc(m.k)}" data-n="${esc(m.n)}">Block</button>`}</div></div>`;
}
function journeySteps(d,me){
  const same=d.members.filter(m=>!m.me&&m.onward===me.onward&&me.onward!==ONWARD[0]).length;
  if(d.type==="station")return [`Left ${EVENT.venue}`,`Walking to ${d.to} as a group`,`Arrived at ${d.to}`,
    me.onward===ONWARD[0]?"Group splits at the station":`${same||"No"} ${same===1?"person continues":"people continue"} your way on the ${me.onward.split(",")[0]}`,"You: home and checked in"];
  if(d.type==="walk")return [`Left ${EVENT.venue}`,"Halfway, staying on main roads",`Arrived in ${d.to}`,"You: home and checked in"];
  return ["Car arrived, plate checked against the booking",`On the way to ${d.to}`,"First drop-off done","You: home and checked in"];
}
// Never two strangers alone: three or more to set off, or a pair only when both agree.
function ruleHTML(d,me){
  if(d.joined>=3)return "";
  if(d.joined===1)return `<p class="rule">Nobody else has joined yet. Sameway never sends a group off below three people without everyone agreeing. You can leave at any time and still make your train.</p>`;
  const other=d.members.find(m=>!m.me);
  return `<div class="rule"><p>Groups set off with three or more. You are two, so both of you must agree to go as a pair.</p>
    <button class="btn line" data-act="pairok">${me.pairOk?"You agreed to go as a pair. Tap to undo":"I'm happy to go as a pair"}</button>
    <p>${esc(other?other.n:"The other person")} ${other&&other.pairOk?"has agreed.":"has not agreed yet."}</p></div>`;
}
function groupView(){
  const d=mine(),me=meIn(d),pd=S.me.pendingId&&D(S.me.pendingId);
  if((!d||!me)&&pd)return `<div class="lead"><h2>My group</h2></div><div class="card"><p>Request sent</p><h3>${esc(title(pd))}</h3>
    <div class="big">Waiting for the leader</div>
    <dl class="kv"><dt>Leaves</dt><dd>${hhmm(pd.at)}, in ${mins(pd.at)} min</dd><dt>Meet</dt><dd>${esc(pd.meet)}</dd></dl>
    <p>The group leader can see your first name, your ticket and your venue photo. You will be let in or told quietly if not.</p>
    <button class="btn line" data-act="cancel">Cancel my request</button></div>`;
  if(!d||!me)return `<div class="lead"><h2>My group</h2></div><div class="card"><h3>You are not in a group yet</h3><p>Pick a departure on the board. You can leave again at any time and nobody is notified.</p><button class="btn" data-act="tab" data-v="board">See the board</button></div>`;
  if(me.home)return `<div class="card" style="border-color:var(--safe)"><h3>Home safe at ${hhmm(me.home)}</h3><p>Your group can see that you checked in.${S.me.contact?" In the live version "+esc(S.me.contact)+" gets a message too.":""}</p>
    <ul class="plain">${d.members.filter(m=>!m.me).map(m=>`<li><b>${esc(m.n)}</b> ${m.home?"checked in at "+hhmm(m.home):"still travelling"}</li>`).join("")}</ul></div>
    <div class="card"><h3>Would you travel with them again?</h3><p>Only the organisers see your answers. Nobody in the group is told.</p>
    <div>${d.members.filter(m=>!m.me).map(m=>`<div class="mem"><div class="av">${esc((m.n||"?")[0].toUpperCase())}</div><div><b>${esc(m.n)}</b></div>
      <div class="yn"><button class="mini${m.fb===true?" yes":""}" data-act="fb" data-k="${esc(m.k)}" data-ok="1" aria-pressed="${m.fb===true}">Yes</button><button class="mini${m.fb===false?" no":""}" data-act="fb" data-k="${esc(m.k)}" data-ok="0" aria-pressed="${m.fb===false}">No</button></div></div>`).join("")}</div>
    <button class="btn ghost" data-act="finish">Done</button></div>`;
  const check=hhmm(d.at+75*MIN);
  if(d.started){
    const st=journeySteps(d,me),step=Math.min(st.length-1,Math.floor((now()-d.started)/8000));
    return `<div class="card"><p>On the way, set off at ${hhmm(d.started)}</p><h3>${esc(title(d))}</h3>
      ${d.pay?`<p class="rule">${d.leaderMe?gbp(d.pay.back)+" collected from "+(d.pay.riders-1)+" "+(d.pay.riders===2?"rider":"riders")+" and paid back to you. Your own share is "+gbp(d.pay.each)+".":"You paid "+gbp(me.paid)+", your equal share of "+gbp(d.fare)+" between "+d.pay.riders+" riders."} Demo payment: no money moved.</p>`:""}
      <ol class="steps">${st.map((s,i)=>`<li class="${i<step?"done":i===step?"now":""}">${esc(s)}</li>`).join("")}</ol>
      <button class="btn safe" data-act="home">I'm home safe</button>
      <div class="btns"><button class="btn line" data-act="share">Share my trip</button><button class="btn warn" data-act="help">I need help</button></div>
      <p>No check-in by ${check}? Sameway asks you once, then alerts ${S.me.contact?esc(S.me.contact):"your trusted contact"}.</p></div>
      <div class="card"><h3>Check-ins</h3><ul class="plain">${d.members.map(m=>`<li><b>${esc(m.me?"You":m.n)}</b> ${m.home?"home at "+hhmm(m.home):"still travelling"}</li>`).join("")}</ul></div>`;
  }
  const m=mins(d.at);
  const same=d.members.filter(x=>!x.me&&x.onward===me.onward&&me.onward!==ONWARD[0]).length;
  return `<div class="card"><p>${TYPE[d.type].label}</p><h3>${esc(title(d))}</h3>
      <div class="big">${m?m+" min":"Leaving now"}</div>
      <dl class="kv"><dt>Leaves</dt><dd>${hhmm(d.at)} sharp</dd><dt>Meet</dt><dd>${esc(d.meet)}</dd><dt>Route</dt><dd>${esc(d.info)}</dd>
      </dl>
      ${d.fare?fareHTML(d)+`<p class="rule">${d.leaderMe?"You book and pay Uber in your own app. When you set off, each rider is charged an equal share and the total is paid back to you.":"You authorised up to "+gbp(me.auth||d.maxShare)+". You are charged your exact share when the car sets off, and it goes to the leader who paid Uber."} Demo payment: no money moves.</p>`:""}
      <div class="code"><span>Group code</span><b>${esc(d.code||"")}</b><small>Everyone in your group sees this same code. Ask to see it at the meeting point. No code, not in your group.</small></div>
      <button class="btn ${me.here?"ghost":""}" data-act="here">${me.here?"You are marked at the meeting point":"I'm at the meeting point"}</button>
      ${ruleHTML(d,me)}
      <button class="btn safe" data-act="setoff"${d.canGo?"":" disabled"}>${d.canGo?"We're setting off":d.joined===2?"Both must agree before setting off":"Setting off needs 3 people"}</button>
      <div class="btns"><button class="btn line" data-act="leave">Leave quietly</button><button class="btn warn" data-act="help">I need help</button></div>
      <p>${ic("shield")} The organisers know who holds each pass, and this trip is logged.</p></div>
    ${d.type==="station"?`<div class="card"><label class="f" for="onward">After the station I'm heading<select id="onward" data-bind="onward">${ONWARD.map(o=>`<option${o===me.onward?" selected":""}>${o}</option>`).join("")}</select></label>
      <p>${me.onward===ONWARD[0]?"Tell the group your onward line to find people going your way.":same?`<b style="color:var(--safe)">${same} ${same===1?"person continues":"people continue"} your way.</b> Stick together past the station.`:"Nobody else on that line in this group yet."}</p></div>`:""}
    ${d.leaderMe?`<div class="card" style="${d.requests&&d.requests.length?"border-color:var(--amber);order:-1":""}"><h3>Requests to join${d.requests&&d.requests.length?" ("+d.requests.length+")":""}</h3>
      ${d.requests&&d.requests.length?d.requests.map(r=>`<div class="req">${avatar(r,true)}<div><b>${esc(r.n)}</b><small>Asked at ${hhmm(r.at)}. Venue photo taken at ${r.ph?hhmm(r.ph):"unknown"}. ${r.via==="ticket"?"Checked in with a ticket, shown below.":"Checked in with the venue code."}</small>
        ${r.tk?(ticketOf(r)?`<img class="shot tk" src="${esc(ticketOf(r))}" alt="Ticket shown by ${esc(r.n)}">`:'<div class="shot empty tk">Loading ticket</div>'):""}
        <div class="btns"><button class="btn safe" data-act="decide" data-k="${esc(r.k)}" data-ok="1">Accept</button><button class="btn line" data-act="decide" data-k="${esc(r.k)}" data-ok="0">Decline</button></div></div></div>`).join("")
      :"<p>You lead this group, so you decide who joins. People who ask appear here with their name, their ticket and a photo taken inside the venue.</p>"}</div>`:""}
    <div class="card"><h3>${d.joined} in this group, ${d.here} at the meeting point</h3>
      <div>${[...d.members].sort((a,b)=>(b.me?1:0)-(a.me?1:0)).map(x=>memberRow(x,d)).join("")}</div></div>`;
}
function safetyView(){
  return `<div class="lead"><h2>Safety</h2></div>
  <div class="card" style="${S.me.pass?"border-color:var(--safe)":""}"><div class="dest">${ic("shield")}${S.me.pass?"Attendee pass active":"No attendee pass yet"}</div>
    ${S.me.pass?`<dl class="kv"><dt>Pass number</dt><dd>${esc(S.me.ticket)}</dd><dt>Name</dt><dd>${esc(S.me.name)}</dd><dt>Proof</dt><dd>${S.me.via==="ticket"?"Your ticket image":"Venue code"}</dd><dt>Checked in</dt><dd>${hhmm(S.me.passAt)}, on this phone only</dd></dl>`:""}
    <p>You get a pass by showing your ticket for this event. A group leader sees your ticket and your venue photo before letting you in. One pass per phone, and your name is locked once it is set.</p>
    ${S.me.pass?"":'<button class="btn" data-act="pass">Enter pass code</button>'}</div>
  <div class="card"><h3>Your venue photo</h3>
    <div class="req">${S.photo&&S.me.photoAt?`<img class="av big" src="${esc(S.photo)}" alt="">`:'<div class="av big">?</div>'}<div><p>${S.me.photoAt?"Taken at "+hhmm(S.me.photoAt)+". ":""}A photo of you inside the venue. Only a group leader you ask to join, and then your group, can see it.</p>
    <button class="btn line" data-act="photo">${S.me.photoAt?"Retake photo":"Take venue photo"}</button></div></div></div>
  <div class="card"><label class="f" for="contact">Trusted contact for check-in alerts<input type="text" id="contact" data-bind="contact" value="${esc(S.me.contact)}" placeholder="Name or phone number" maxlength="40" autocomplete="off"></label>
    <p>Your trusted contact stays on this phone. It is not sent to the board.</p></div>
  <div class="card"><h3>Event safety contact</h3><p><b style="color:var(--ink)">${EVENT.contact}</b> has agreed to receive reports tonight and act on them until the last group checks in.</p><button class="btn warn" data-act="help">Report a concern</button></div>
  <div class="card"><h3>How Sameway protects you</h3><ul class="plain">
    <li><b>Private browsing.</b> The board shows counts, never names or faces.</li>
    <li><b>Never two strangers alone.</b> Groups set off with three or more, or as a pair only when both agree.</li>
    <li><b>Group code.</b> Everyone in your group shows the same code at the meeting point.</li>
    <li><b>Ticket and photo.</b> Everyone shows a ticket for this event and a photo taken inside it before a leader lets them in.</li>
    <li><b>Fixed times.</b> Groups leave on the minute, so you can still make your train if nobody joins.</li>
    <li><b>Quiet exit.</b> Leave or block without anyone being told.</li>
    <li><b>Open until home.</b> The trip closes only when you check in.</li></ul></div>
  <button class="link" data-act="orgopen" style="align-self:center">Organiser sign-in</button>`;
}
function orgView(){
  const o=S.org;
  if(!o)return `<div class="lead"><h2>Organiser</h2></div><div class="card"><p>Loading.</p></div>`;
  const st=o.stats,tile=(n,l)=>`<div class="tile"><b>${n}</b><span>${l}</span></div>`;
  return `<div class="lead"><h2>Organiser</h2><span>${EVENT.name}, live</span></div>
  <div class="tiles">${tile(st.passes,"passes active")}${tile(st.inGroups,"in groups")}${tile(st.travelling,"travelling")}${tile(st.home,"home safe")}</div>
  <div class="card" style="${o.reports.length?"border-color:var(--alert)":""}"><h3>Reports (${o.reports.length})</h3>${o.reports.length?`<ul class="plain">${o.reports.map(r=>`<li><b>${esc(r.by.n)}</b> (${esc(r.by.t)}) at ${hhmm(r.at)}, ${esc(r.trip)}</li>`).join("")}</ul>`:"<p>No reports tonight.</p>"}</div>
  <div class="card"><h3>Would not travel again (${o.concerns.length})</h3>${o.concerns.length?`<ul class="plain">${o.concerns.map(c=>`<li><b>${esc(c.about.n)}</b> (${esc(c.about.t)}), flagged by ${esc(c.by.n)} at ${hhmm(c.at)}</li>`).join("")}</ul>`:"<p>No concerns raised after trips.</p>"}</div>
  <div class="card"><h3>Groups (${o.trips.length})</h3>${o.trips.length?o.trips.map(t=>`<div class="trip"><b>${esc(t.title)}</b><small>${t.started?"Set off "+hhmm(t.started):"Leaves "+hhmm(t.at)}. Leader ${esc(t.leader)}. Code ${esc(t.code)}.${t.pending?" "+t.pending+" waiting to join.":""}${t.fare?" Fare "+gbp(t.fare)+(t.pay?", "+gbp(t.pay.back)+" paid back to the leader.":", not settled yet."):""}</small>
    <ul class="plain">${t.members.map(m=>`<li><b>${esc(m.n)}</b> (${esc(m.t)}) ${m.home?'<span style="color:var(--safe)">home at '+hhmm(m.home)+"</span>":t.started?'<span style="color:var(--amber)">travelling</span>':m.here?"at meeting point":"joined"}</li>`).join("")}</ul></div>`).join(""):"<p>No groups yet.</p>"}</div>
  <div class="card"><h3>Passes (${o.passes.length})</h3>${o.passes.length?o.passes.map(p=>`<div class="mem"><div class="av">${esc((p.n||"?")[0].toUpperCase())}</div><div><b>${esc(p.n)}</b><small>${esc(p.t)}, activated ${hhmm(p.at)}${p.no?". "+p.no+" would not travel again":""}</small></div>
    ${p.revoked?'<span class="tag" style="color:var(--alert)">Revoked</span>':`<button class="mini" data-act="revoke" data-pid="${esc(p.pid)}">Revoke</button>`}</div>`).join(""):"<p>No passes activated yet.</p>"}</div>
  <button class="btn warn" data-act="orgreset">Clear the board</button>`;
}
function sheetHTML(){
  if(!S.sheet)return "";
  let b="";
  if(S.sheet==="detail"){const d=D(S.openId);if(!d){S.sheet=null;return ""}
    b=`<div class="chips">${tags(d)}</div><h3>${esc(title(d))}</h3><p>${TYPE[d.type].verb}. ${esc(d.info)}.</p>
    <dl class="kv"><dt>Leaves</dt><dd>${hhmm(d.at)}, in ${mins(d.at)} min</dd><dt>Meet</dt><dd>${esc(d.meet)}</dd><dt>Joined</dt><dd>${d.joined} ${d.joined===1?"person":"people"}</dd><dt>Already there</dt><dd>${d.here} at the meeting point</dd>
    </dl>
    ${d.fare?fareHTML(d,d.mine?0:1):""}
    ${d.joined<2&&!d.mine?'<p style="color:var(--amber)">Only one person so far. You would make it a pair.</p>':""}
    ${d.flagged&&!d.mine?'<p style="color:var(--alert)">Someone you blocked is in this group. Only you can see this note.</p>':""}
    ${d.mine?'<button class="btn" data-act="tab" data-v="group">Open my group</button>':full(d)?'<button class="btn" disabled>Car is full</button>':
      d.requested?'<button class="btn" disabled>Request pending</button><button class="btn line" data-act="cancel">Cancel my request</button>':
      `<button class="btn" data-act="join" data-id="${esc(d.id)}">Ask to join</button>`}
    <p>This is a private group. The leader sees your first name, your ticket and a photo of you taken inside the venue, then accepts or declines. Everyone inside has shown a ticket for this event.${d.need&&!d.mine?" This group sets off once it has three people.":""}</p>`;
  }else if(S.sheet==="pass"){
    // Scanning the QR code inside the venue is the check-in. Typing a code is only the fallback.
    b=S.viaQR&&!S.manual?`<h3>You're checked in at ${EVENT.name}</h3><p>You scanned the ${EVENT.name} code inside the venue, so we know you are here. Add your first name and you are ready.</p>
    <label class="f" for="pname">Your first name<input type="text" id="pname" data-bind-s="pname" value="${esc(S.pname)}" placeholder="e.g. Alex" maxlength="20" autocomplete="off"></label>
    ${S.codeErr?`<p style="color:var(--alert)">${esc(S.codeErr)}</p>`:""}
    <button class="btn" data-act="passok">Get my pass</button>
    <button class="link" data-act="manual" style="align-self:center">Enter a code by hand instead</button>`
    :S.manual?`<h3>Enter a venue code</h3><p>Some venues show a Sameway code on posters or screens. If yours does, type it here.</p>
    <label class="f" for="pname">Your first name<input type="text" id="pname" data-bind-s="pname" value="${esc(S.pname)}" placeholder="e.g. Alex" maxlength="20" autocomplete="off"></label>
    <label class="f" for="code">Venue code<input type="text" id="code" data-bind-s="code" value="${esc(S.code)}" placeholder="Shown on the venue posters" autocomplete="off" autocapitalize="characters"></label>
    ${S.codeErr?`<p style="color:var(--alert)">${esc(S.codeErr)}</p>`:""}
    <button class="btn" data-act="passok">Get my pass</button>
    <button class="link" data-act="useticket" style="align-self:center">Use my ticket instead</button>`
    :`<h3>Show your ticket</h3><p>Add a screenshot or photo of your ${EVENT.name} ticket. The group leader sees it when you ask to join, to check you are at the same event.</p>
    <p class="rule">Cover or crop out the barcode or QR code first, so nobody can copy your ticket.</p>
    <label class="f" for="pname">Your first name<input type="text" id="pname" data-bind-s="pname" value="${esc(S.pname)}" placeholder="e.g. Alex" maxlength="20" autocomplete="off"></label>
    ${S.ticketDraft?`<img class="shot" src="${esc(S.ticketDraft)}" alt="Your ticket">`:""}
    <label class="btn ${S.ticketDraft?"line":""}" for="ticketIn" style="text-align:center">${S.ticketDraft?"Change ticket image":"Add ticket screenshot or photo"}</label>
    ${S.codeErr?`<p style="color:var(--alert)">${esc(S.codeErr)}</p>`:""}
    ${S.ticketDraft?'<button class="btn" data-act="passok">Get my pass</button>':""}
    <button class="link" data-act="manual" style="align-self:center">I have a venue code instead</button>`;
  }else if(S.sheet==="create"){const f=S.draft;
    b=`<h3>Start a departure</h3><p>It goes on the board with a fixed time. You lead the group and approve everyone who asks to join. Others see the headcount, not your name.</p>
    <label class="f" for="d-type">Type<select id="d-type" data-draft="type">${Object.keys(TYPE).map(k=>`<option value="${k}"${f.type===k?" selected":""}>${TYPE[k].label}</option>`).join("")}</select></label>
    <label class="f" for="d-to">${f.type==="station"?"Station":"Destination area"}<input type="text" id="d-to" data-draft="to" value="${esc(f.to)}" placeholder="${f.type==="station"?"e.g. Russell Square":"e.g. Kentish Town"}" maxlength="40" autocomplete="off"></label>
    <label class="f" for="d-in">Leaving in<select id="d-in" data-draft="inMin">${[10,15,20,30,45].map(n=>`<option value="${n}"${+f.inMin===n?" selected":""}>${n} minutes</option>`).join("")}</select></label>
    <label class="f" for="d-meet">Meeting point<select id="d-meet" data-draft="meet">${MEETS.map(x=>`<option${f.meet===x?" selected":""}>${x}</option>`).join("")}</select></label>
    <label class="chk" for="d-sf"><input type="checkbox" id="d-sf" data-draft="stepfree"${f.stepfree?" checked":""}>This route is step-free</label>
    ${f.type==="ride"?`<label class="f" for="d-fare">Uber price for the whole car, in pounds<input type="text" inputmode="decimal" id="d-fare" data-draft="fare" value="${esc(f.fare)}" placeholder="e.g. 28.50" autocomplete="off"></label>
      ${f.shot?`<img class="shot" src="${esc(f.shot)}" alt="Your Uber price screenshot">`:""}
      <label class="btn line" for="shotIn" style="text-align:center">${f.shot?"Change screenshot":"Add screenshot of the Uber price"}</label>
      <p>Riders see this screenshot before they pay. You book and pay Uber yourself, and their shares are paid back to you at set-off.</p>`:""}
    <button class="btn" data-act="createok">Put it on the board</button>`;
  }else if(S.sheet==="help"){
    b=`<h3>What do you need?</h3>
    <button class="btn line" data-act="report">Tell the event safety contact</button><p>${EVENT.contact}. Your group is not told who reported.</p>
    ${mine()?'<button class="btn line" data-act="leave">Leave this group quietly</button>':""}
    <div class="card" style="border-color:var(--alert)"><b>In immediate danger, call 999</b><p>British Transport Police: text 61016 from any station or train.</p></div>`;
  }else if(S.sheet==="photo"){const p=S.photoDraft||(S.me.photoAt?S.photo:"");
    b=`<h3>Take a photo inside the venue</h3><p>Take it now, with the event behind you. The group leader uses it to see you are really here, and your group uses it to find you at the meeting point.</p>
    ${p?`<img class="shot" src="${esc(p)}" alt="Your venue photo">`:'<div class="shot empty">No photo yet</div>'}
    <label class="btn ${S.photoDraft?"line":""}" for="photoIn" style="text-align:center">${p?"Retake photo":"Open camera"}</label>
    ${S.photoDraft?'<button class="btn" data-act="photook">Use this photo</button>':""}
    <p>Only a group leader you ask to join, and then your own group, can see it.</p>`;
  }else if(S.sheet==="pay"){const d=D(S.pending);if(!d){S.sheet=null;return ""}
    b=`<h3>Authorise your share</h3><p>The leader books and pays Uber. Sameway collects each rider's share and pays the leader back.</p>
    ${fareHTML(d,1)}
    <p class="rule">You authorise a hold of up to ${gbp(d.maxShare)}, the share if only two people ride. You are charged your exact share when the car sets off, and nothing if you are declined or leave before then.</p>
    <button class="btn" data-act="payok">Authorise up to ${gbp(d.maxShare)}</button>
    <p>Demo payment: no card is asked for and no money moves.</p>`;
  }else if(S.sheet==="org"){
    b=`<h3>Organiser sign-in</h3><p>For event staff. Shows passes, groups, check-ins, reports and private feedback.</p>
    <label class="f" for="rkey">Organiser key<input type="text" id="rkey" data-bind-s="rkey" value="${esc(S.rkey)}" autocomplete="off"></label>
    <button class="btn" data-act="orgok">Open organiser view</button>`;
  }
  return `<div class="sheetwrap" data-act="close"><div class="sheet" role="dialog" aria-modal="true">${b}<button class="link" data-act="close" style="align-self:center">Close</button></div></div>`;
}
let lastHTML="";
function render(){
  const app=document.getElementById("app"),a=document.activeElement,fid=a&&a.id,sel=a&&a.selectionStart;
  const sc=app.querySelector(".scroll"),top=sc?sc.scrollTop:0,sh=app.querySelector(".sheet"),shTop=sh?sh.scrollTop:0;
  const tabs=[["board","Board"],["group","My group"],["safety","Safety"]];if(S.okey)tabs.push(["org","Organiser"]);
  const md=mine(),nreq=md&&md.requests?md.requests.length:0;
  const html=`<header><div class="logo"><i><b></b><b></b><b></b></i>Sameway<span class="live${S.live?" on":""}">${S.live?"Live":"Offline"}</span></div><div class="ev"><b>${EVENT.name}, ends ${EVENT.ends}</b>${EVENT.venue}</div></header>
    <div class="scroll">${S.tab==="board"?boardView():S.tab==="group"?groupView():S.tab==="org"?orgView():safetyView()}</div>
    <nav>${tabs.map(([k,l])=>`<button data-act="tab" data-v="${k}" aria-current="${S.tab===k}">${l}${k==="group"&&nreq?`<span class="badge">${nreq}</span>`:k==="group"&&(md||S.me.pendingId)?'<span class="dot"></span>':""}</button>`).join("")}</nav>
    ${sheetHTML()}${S.toast?`<div class="toast" role="status">${esc(S.toast)}</div>`:""}`;
  if(html===lastHTML)return; // nothing changed, so leave the page alone and never swallow a tap
  lastHTML=html;app.innerHTML=html;
  const ns=app.querySelector(".scroll");if(ns)ns.scrollTop=top;
  const nsh=app.querySelector(".sheet");if(nsh)nsh.scrollTop=shTop;
  if(fid){const el=document.getElementById(fid);if(el){el.focus();try{if(sel!=null&&el.setSelectionRange)el.setSelectionRange(sel,sel)}catch(e){}}}
}
// Asking to join needs a pass, then a venue photo, then the leader's approval.
async function proceed(){
  const p=S.pending;if(!p)return;
  if(!S.me.pass){S.sheet="pass";return}
  if(!S.me.photoAt){S.photoDraft="";S.sheet="photo";return}
  if(p==="create"){S.pending=null;S.sheet="create";return}
  const pd=D(p);
  if(pd&&pd.fare&&S.authFor!==p){S.sheet="pay";return}
  S.pending=null;
  const v=await api("request",{id:p,onward:S.me.onward,auth:S.authFor===p});
  S.authFor=null;
  if(v.ok){S.sheet=null;S.tab="group";toast("Request sent. The group leader decides who joins.")}
  else if(v.err==="pass"||v.err==="photo"){if(v.err==="photo")S.me.photoAt=0;S.pending=p;return proceed()}
  else if(v.err!=="net")toast(ERR[v.err]||"Could not send the request. Try again.");
}
const ACT={
  tab:e=>{S.tab=e.dataset.v;S.sheet=null},
  filter:e=>{S.filter=e.dataset.v},
  step:()=>{S.stepOnly=!S.stepOnly},
  open:e=>{S.openId=e.dataset.id;S.sheet="detail"},
  close:(e,ev)=>{if(ev.target===e)S.sheet=null},
  join:e=>{S.pending=e.dataset.id;return proceed()},
  cancel:async()=>{S.me.pendingId=null;const v=await api("cancel");if(v.ok){S.sheet=null;toast("Request cancelled.")}},
  decide:async e=>{const ok=e.dataset.ok==="1",v=await api("decide",{k:e.dataset.k,ok});
    if(v.ok)toast(ok?"Accepted. They are in your group now.":"Declined. They were told quietly.");else if(v.err!=="net")toast(ERR[v.err]||"Could not do that.")},
  payok:()=>{S.authFor=S.pending;S.sheet=null;return proceed()},
  photo:()=>{S.photoDraft="";S.sheet="photo"},
  photook:async()=>{const v=await api("photo",{photo:S.photoDraft});
    if(v.ok){S.photo=S.photoDraft;ls.set("convoy-photo",S.photo);S.photoDraft="";S.sheet=null;toast("Venue photo saved.");await proceed()}
    else if(v.err!=="net")toast(ERR[v.err]||"Could not save the photo.")},
  orgopen:()=>{if(S.okey){S.tab="org";return}S.sheet="org"},
  orgok:async()=>{const v=await api("admin",{key:S.rkey});if(v.admin){S.okey=S.rkey;S.rkey="";S.org=v.admin;S.sheet=null;S.tab="org"}else if(v.err!=="net")toast(ERR[v.err]||"Could not sign in.")},
  revoke:async e=>{const v=await api("revoke",{key:S.okey,pid:e.dataset.pid});if(v.admin){S.org=v.admin;toast("Pass revoked. They are removed from every group.")}},
  orgreset:async()=>{const v=await api("reset",{key:S.okey});if(v.ok){toast("Board cleared.");const a=await api("admin",{key:S.okey});if(a.admin)S.org=a.admin}},
  pass:()=>{S.sheet="pass"},
  manual:()=>{S.manual=true;S.viaQR=false;S.code="";S.codeErr=""},
  useticket:()=>{S.manual=false;S.viaQR=false;S.codeErr=""},
  poster:()=>{document.getElementById("poster").hidden=!document.getElementById("poster").hidden},
  passok:async()=>{const byTicket=!S.manual&&!S.viaQR;
    if(byTicket&&!S.ticketDraft){S.codeErr="Add your ticket screenshot or photo first.";return}
    const v=await api("pass",byTicket?{name:S.pname,ticket:S.ticketDraft}:{code:S.code,name:S.pname});if(v.ok){S.manual=false;S.ticketDraft=""}
    if(v.err==="badticket")S.codeErr="That image did not work. Try another screenshot or photo.";
    if(v.ok){S.codeErr="";S.sheet=null;toast("Attendee pass active.");await proceed()}
    else if(v.err==="revoked")S.codeErr="This pass was revoked by the organisers. Speak to the organiser desk.";
    else if(v.err==="badcode"){S.codeErr="That code is not valid for this event. Check it, or use your ticket instead.";S.viaQR=false;S.manual=true}
    else if(v.err==="noname")S.codeErr="Enter your first name.";
    else if(v.err==="used")S.codeErr="That code is already in use on another phone. Ask staff for help."},
  create:()=>{S.pending="create";return proceed()},
  createok:async()=>{const f=S.draft;if(!f.to.trim()){toast(ERR.empty);return}
    if(f.type==="ride"){const n=parseFloat(String(f.fare).replace(/[£,\s]/g,""));if(!(n>=3&&n<=500)){toast(ERR.fare);return}if(!f.shot){toast(ERR.shot);return}}
    const v=await api("create",{type:f.type,to:f.to,inMin:f.inMin,meet:f.meet,stepfree:f.stepfree,onward:S.me.onward,
      fare:parseFloat(String(f.fare).replace(/[£,\s]/g,"")),shot:f.type==="ride"?f.shot:""});
    if(v.ok){S.draft.to="";S.draft.fare="";S.draft.shot="";S.sheet=null;S.tab="group";toast("Your group is on the board. You are the leader.")}
    else if(v.err==="pass"||v.err==="photo"){if(v.err==="photo")S.me.photoAt=0;S.pending="create";return proceed()}else if(v.err!=="net")toast(ERR[v.err]||"Could not create it. Try again.")},
  here:()=>{const me=meIn(mine());return api("here",{on:!(me&&me.here)})},
  setoff:async()=>{const v=await api("setoff");if(v.ok)toast("Trip started for the whole group. Check in when you are home.");else if(v.err!=="net")toast(ERR[v.err]||"Could not set off.")},
  pairok:()=>{const me=meIn(mine());return api("pairok",{on:!(me&&me.pairOk)})},
  fb:async e=>{const v=await api("feedback",{k:e.dataset.k,ok:e.dataset.ok==="1"});if(v.ok)toast("Thanks. Only the organisers see this.")},
  home:()=>api("home"),
  finish:async()=>{await api("leave");S.tab="board"},
  leave:async()=>{const v=await api("leave");if(v.ok){S.sheet=null;S.tab="board";toast("You left. Nobody was notified.")}},
  block:async e=>{const v=await api("block",{k:e.dataset.k});if(v.ok)toast(e.dataset.n+" is blocked and can't join your groups. Leave quietly if you want out now.")},
  help:()=>{S.sheet="help"},
  report:async()=>{const v=await api("report");S.sheet=null;if(v.ok)toast("Report logged for "+EVENT.contact+". Demo: there is no organiser inbox yet.")},
  share:()=>{const d=mine();if(!d)return;const t=`I'm travelling home from ${EVENT.name} with a Sameway group (${title(d)}). I'll check in when I'm home.`;
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast("Trip message copied. Paste it to someone you trust.")).catch(()=>toast("Could not copy on this device.")).finally(render)}
};
document.addEventListener("click",ev=>{const e=ev.target.closest("[data-act]");if(!e)return;const f=ACT[e.dataset.act];if(!f)return;
  const r=f(e,ev);render();if(r&&r.then)r.then(render,render)});
document.addEventListener("input",ev=>{const e=ev.target;
  if(e.dataset.bind){S.me[e.dataset.bind]=e.value;save();
    if(e.dataset.bind==="onward")api("onward",{onward:e.value}).then(render)}
  else if(e.dataset.bindS){S[e.dataset.bindS]=e.value}
  else if(e.dataset.draft){S.draft[e.dataset.draft]=e.type==="checkbox"?e.checked:e.value;if(e.tagName==="SELECT")render()}});
document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&S.sheet){S.sheet=null;render()}
  if(ev.key==="Enter"&&(ev.target.id==="code"||ev.target.id==="pname")){ACT.passok().then(render)}});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll()});

render();
poll().then(()=>{if(!S.loaded){S.failed=true;render()}});
setInterval(poll,2500);
setInterval(()=>{const a=document.activeElement;if(!(a&&a.tagName==="SELECT"))render()},15000);

// The camera input lives outside the app so a redraw never loses the photo being taken.
document.getElementById("photoIn").addEventListener("change",async ev=>{
  const f=ev.target.files&&ev.target.files[0];ev.target.value="";if(!f)return;
  try{S.photoDraft=await shrink(f);if(S.sheet!=="photo")S.sheet="photo"}catch(e){toast("That photo did not work. Try taking it again.")}
  render();
});

document.getElementById("ticketIn").addEventListener("change",async ev=>{
  const f=ev.target.files&&ev.target.files[0];ev.target.value="";if(!f)return;
  try{S.ticketDraft=await shrink(f,900,0.7);S.codeErr=""}catch(e){toast("That image did not work. Try another screenshot or photo.")}
  render();
});
document.getElementById("shotIn").addEventListener("change",async ev=>{
  const f=ev.target.files&&ev.target.files[0];ev.target.value="";if(!f)return;
  try{S.draft.shot=await shrink(f,900,0.7)}catch(e){toast("That screenshot did not work. Try another image.")}
  render();
});

// The venue poster: one QR code that opens the board and checks the person in. Tap it to show it full screen.
(function(){const el=document.getElementById("qr"),big=document.getElementById("posterqr");
  if(!el||typeof qrcode!=="function"||!/^https?:/.test(location.protocol))return;
  try{const q=qrcode(0,"M");q.addData(location.origin+location.pathname);q.make();
    el.innerHTML=`<button class="qrbtn" data-act="poster" aria-label="Show the venue poster full screen">${q.createSvgTag({cellSize:4,margin:2})}</button><span><b>Scan to open Sameway.</b> Tap the code to show it full screen.</span>`;
    if(big)big.innerHTML=q.createSvgTag({cellSize:8,margin:2})}catch(e){}})();
