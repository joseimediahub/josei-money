// JOsei Money — main UI. Screens: Home, Money (day/month), Limits, Ledger.
// Text readers live in parse.js, storage/sync in store.js.
import './styles.css';
import { CATS, CAT, INC, INCL, KW, ACCTS, todayISO, addDays, okDate, pad, parseQuick, parseAlerts, guessCat } from './parse.js';
import { Store, getConfig, setConfig, builtIn } from './store.js';
import { isBlank, DATA_KEY } from './sync.js';
import { mergeLedgers, itemIds } from './merge.js';
import { BILL_PRESETS, billRows, billSummary, whenText } from './bills.js';
// The owner's workbook (seed/*.json) is private: it is never uploaded (see .gitignore) and never built into the
// online app. It loads only when running locally (npm run dev) on a device that has no saved data yet.
const seedFiles=import.meta.env.DEV?import.meta.glob('../seed/*.json',{import:'default'}):{};

const N=[['name','Client / job','text'],['amt','Amount (GH₵)','num'],['note','Notes','text']];
const Q=[['name','Item','text'],['qty','Qty','num'],['price','Unit price (GH₵)','num'],['note','Notes','text']];
const qv=x=>(+x.qty||0)*(+x.price||0);
const SEC={
cashIn:{t:'Cash in',sub:'Tick a job when the money comes in.',f:N,v:x=>+x.amt||0,add:'New income'},
toPay:{t:'To pay',sub:'People and obligations. Remaining = total − paid.',f:[['name','Who / what','text'],['total','Total (GH₵)','num'],['paid','Paid so far (GH₵)','num'],['note','Notes','text']],v:x=>(+x.total||0)-(+x.paid||0),add:'New payment owed'},
equip:{t:'Equipment',sub:'Active gear purchases. Line total = qty × unit price.',f:Q,v:qv,add:'New equipment'},
hold:{t:'On hold',sub:'Paused purchases. Not counted in the balance until moved to Equipment.',f:Q,v:qv,add:'New on-hold item'},
setup:{t:'New setup',sub:'Framory print and finishing equipment.',f:[['name','Item','text'],['amt','Est. price (GH₵)','num'],['note','Notes','text']],v:x=>+x.amt||0,add:'New setup item'},
projects:{t:'Big projects',sub:'House, car and other big goals.',f:[['name','Project','text'],['amt','Amount (GH₵)','num'],['note','Notes','text']],v:x=>+x.amt||0,add:'New project'},
pending:{t:'Pending jobs',sub:'Photobooks and frames owed to clients. No cash value.',f:[['client','Client','text'],['item','Item','select',['Photobook','Frame','Other']],['note','Notes','text']],add:'New pending job'}};
const ORDER=['cashIn','toPay','equip','hold','setup','projects','pending'];
const ACOL={'MoMo':'#f2c200','Access Bank':'#e8641b','Cash':'#1f9e8f'};
const OUT=[['toPay','To pay','#e23b4e'],['equip','Equipment','#7d4be0'],['setup','New setup','#e5a91f'],['projects','Big projects','#a8833a']];
const MN=['January','February','March','April','May','June','July','August','September','October','November','December'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* Amounts are hidden until the eye is tapped (remembered on this device). */
let hideAmts=(()=>{try{return localStorage.getItem('josei-money-hide')!=='0'}catch{return true}})();
const MASK='GH₵ ••••••';
const fmt=n=>{if(hideAmts)return MASK;const a=Math.abs(Math.round(n*100)/100);return (n<0?'−':'')+'GH₵ '+a.toLocaleString('en-US',{minimumFractionDigits:a%1?2:0,maximumFractionDigits:2})};
const fmt0=n=>hideAmts?MASK:(n<0?'−':'')+'GH₵ '+Math.abs(Math.round(n)).toLocaleString('en-US');
const uid=()=>Math.random().toString(36).slice(2,10);
const today=todayISO;
const mLabel=m=>MN[+m.slice(5,7)-1]+' '+m.slice(0,4);
const daysIn=m=>new Date(+m.slice(0,4),+m.slice(5,7),0).getDate();
const shiftM=(m,n)=>{const d=new Date(+m.slice(0,4),+m.slice(5,7)-1+n,1);return d.getFullYear()+'-'+pad(d.getMonth()+1)};
const dayLabel=s=>s===today()?'Today':s===addDays(today(),-1)?'Yesterday':new Date(s+'T12:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
const blank=()=>{const o={month:'November 2026',goal:100000,budgets:{},spend:[],inc:[],limits:{day:0,month:0,strict:false},accts:{},seen:[],del:[],bills:[]};ORDER.forEach(k=>o[k]=[]);return o};
const norm=d=>{const o=blank();if(!d)return o;if(typeof d.month==='string')o.month=d.month;if(+d.goal>0)o.goal=+d.goal;
if(d.budgets&&typeof d.budgets==='object')CATS.forEach(([k])=>{if(+d.budgets[k]>0)o.budgets[k]=+d.budgets[k]});
if(d.limits&&typeof d.limits==='object')o.limits={day:+d.limits.day>0?+d.limits.day:0,month:+d.limits.month>0?+d.limits.month:0,strict:!!d.limits.strict};
if(d.accts&&typeof d.accts==='object')ACCTS.forEach(a=>{const v=d.accts[a];if(v&&isFinite(+v.bal))o.accts[a]={bal:+v.bal,at:okDate(v.at)?v.at:today(),...(v.v?{v:String(v.v)}:{})}});
if(Array.isArray(d.seen))o.seen=d.seen.filter(s=>typeof s==='string').slice(-600);
if(Array.isArray(d.del))o.del=d.del.filter(s=>typeof s==='string').slice(-2000);
['spend','inc','bills',...ORDER].forEach(k=>{if(Array.isArray(d[k]))o[k]=d[k].filter(x=>x&&typeof x==='object').map(x=>({...x,id:String(x.id||uid())}))});
o.spend=o.spend.filter(x=>okDate(x.date));o.spend.forEach(x=>{if(!CAT[x.cat])x.cat='other'});
o.inc=o.inc.filter(x=>okDate(x.date));o.inc.forEach(x=>{if(!INCL[x.src])x.src='other'});
o.bills=o.bills.filter(b=>b.name).map(b=>({...b,cat:CAT[b.cat]?b.cat:'other',amt:+b.amt||0,due:Math.min(31,Math.max(1,Math.round(+b.due||1))),acct:ACCTS.includes(b.acct)?b.acct:'MoMo',est:!!b.est,match:String(b.match||''),paid:b.paid&&typeof b.paid==='object'?b.paid:{},nm:Array.isArray(b.nm)?b.nm:[]}));return o};
let st=blank(),view='home',lsec='cashIn',q='',fil='',per='month',vm=today().slice(0,7),vd=today(),ref=null,mode='ready',readOnly=false,undoSnap=null,stale=false,toastT=null,ed=null,inboxIds=[];
const tot=k=>st[k].reduce((s,x)=>s+SEC[k].v(x),0);
const sync=(t,c)=>{$('sync').innerHTML='<span></span>';$('sync').firstChild.textContent=t;$('sync').style.setProperty('--dot',c||'#8a93b8');const u=$('upd');if(u)u.outerHTML=updLine()};
// Coloured tiles carry their own light text, so they stay readable in the light themes.
const bg=c=>c.startsWith('var')?`background:${c}`:`background:${c};color:#fff`;
const budTotal=()=>CATS.reduce((s,[k])=>s+(st.budgets[k]||0),0);
const sum=a=>a.reduce((s,x)=>s+(+x.amt||0),0);
const outOn=d=>st.spend.filter(x=>x.date===d),inOn=d=>st.inc.filter(x=>x.date===d);
const outM=m=>st.spend.filter(x=>x.date.slice(0,7)===m),inM=m=>st.inc.filter(x=>x.date.slice(0,7)===m);
const mLimit=()=>st.limits.month||budTotal();
function totals(){const gin=tot('cashIn'),parts=OUT.map(([k,l,c])=>({k,l,c,v:tot(k)})),out=parts.reduce((s,p)=>s+p.v,0);return{gin,parts,out,net:gin-out,rec:st.cashIn.filter(x=>x.got).reduce((s,x)=>s+(+x.amt||0),0)}}
function donut(parts,size,center,fs){const t=parts.reduce((s,p)=>s+p.v,0);let a=0;const g=t>0?parts.filter(p=>p.v>0).map(p=>{const s=a;a+=p.v/t*100;return `${p.c} ${s}% ${a}%`}).join(','):'var(--track) 0 100%';
return `<div class="dwrap"><div class="donut" style="--s:${size}px;background:conic-gradient(${g})"></div><div class="dc" style="--fs:${fs||15}px">${center}</div></div>`}
const catSpend=items=>CATS.map(([k,l,c])=>({k,l,c,v:sum(items.filter(x=>x.cat===k))}));

/* ---------- alerts: over / under spending ---------- */
function alerts(){
const A=[],td=today(),m=td.slice(0,7),L=st.limits,dS=sum(outOn(td)),mS=sum(outM(m)),mI=sum(inM(m)),day=+td.slice(8,10),dim=daysIn(m),ML=mLimit();
if(L.day){if(dS>L.day)A.push(['red','Over today’s limit',`You’ve spent ${fmt0(dS)} today, ${fmt0(dS-L.day)} past your ${fmt0(L.day)} daily limit. Stop spending for today.`]);
else if(dS>=L.day*.8)A.push(['amber','Close to today’s limit',`${fmt0(dS)} of ${fmt0(L.day)} used. Only ${fmt0(L.day-dS)} left today.`])}
if(ML){if(mS>ML)A.push(['red','Over the monthly limit',`${fmt0(mS)} spent in ${MN[+m.slice(5)-1]}, ${fmt0(mS-ML)} over your ${fmt0(ML)} limit.`]);
else if(mS>=ML*.85)A.push(['amber','Monthly limit nearly used',`${Math.round(mS/ML*100)}% of ${fmt0(ML)} gone with ${dim-day} days left.`]);
if(day>=5&&mS<=ML){const pace=ML*day/dim;
if(mS>pace*1.15)A.push(['amber','Overspending for this point in the month',`You’ve spent ${fmt0(mS)}. At a steady pace you’d be at about ${fmt0(pace)}. Slow down to about ${fmt0(Math.max(0,(ML-mS)/Math.max(1,dim-day+1)))} a day.`]);
else if(mS<pace*.7)A.push(['green','Underspending, well done',`You’re ${fmt0(pace-mS)} below your normal pace. Consider moving it to your ${fmt0(st.goal)} goal.`])}}
CATS.forEach(([k,l])=>{const b=st.budgets[k];if(!b)return;const v=sum(outM(m).filter(x=>x.cat===k));if(v>b)A.push(['red',l+' is over budget',`${fmt0(v)} spent of ${fmt0(b)}.`]);else if(v>=b*.85)A.push(['amber',l+' is nearly used up',`${fmt0(v)} of ${fmt0(b)} spent.`])});
if(mS>0&&mS>mI&&day>=7)A.push(['amber','Spending more than you’re receiving',`${MN[+m.slice(5)-1]}: ${fmt0(mI)} in, ${fmt0(mS)} out.`]);
billRows(st.bills,m,st.spend,td).forEach(r=>{if(r.state==='overdue')A.push(['red',r.b.name+' is overdue',`${fmt0(r.amt)} was due ${dayLabel(r.date)}. Pay it, or mark it paid in Bills.`]);else if(r.state==='soon')A.push(['amber',r.b.name+' is due '+whenText(r.days),`${r.b.est?'About ':''}${fmt0(r.amt)} from ${r.b.acct}.`])});
const rank={red:0,amber:1,green:2};return A.sort((a,b)=>rank[a[0]]-rank[b[0]]);
}
const alertHtml=a=>`<div class="alert a-${a[0]}"><span class="ai">${a[0]==='green'?'✓':'!'}</span><span><b>${a[1]}</b><small>${a[2]}</small></span></div>`;
function limitCheck(add,date,cat){
const L=st.limits,o=[],m=date.slice(0,7),dS=sum(outOn(date))+add,mS=sum(outM(m))+add,ML=mLimit(),b=st.budgets[cat];
if(L.day&&dS>L.day)o.push(`your daily limit of ${fmt0(L.day)} (by ${fmt0(dS-L.day)})`);
if(ML&&mS>ML)o.push(`your monthly limit of ${fmt0(ML)} (by ${fmt0(mS-ML)})`);
if(b){const v=sum(outM(m).filter(x=>x.cat===cat))+add;if(v>b)o.push(`your ${CAT[cat].l} budget of ${fmt0(b)} (by ${fmt0(v-b)})`)}
return o;
}

/* ---------- views ---------- */
const chev='<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const svg=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const QA=[['spent','Spent','<path d="M7 17L17 7M9 7h8v8"/>'],['recv','Received','<path d="M17 7L7 17M15 17H7V9"/>'],['topay','Pay a debt','<path d="M4 7h16v11H4zM4 11h16M8 15h3"/>'],['alert','Paste alert','<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'],
['bills','Bills','<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'],['voice','Voice','<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'],['ask','Ask','<path d="M12 3l1.8 4.9L19 9.7l-4.9 1.8L12 16.5l-1.8-4.9L5 9.7l5.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>'],['week','This week','<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>']];
const ago=t=>{const m=Math.floor((Date.now()-t)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.floor(m/60)+' h ago':new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short'})};
/** The line under the balances: says honestly whether this device matches the cloud. Tap to refresh. */
function updLine(){const s=store,[c,t]=!s.configured?['','Saved on this device only']:!s.signedIn?['warn','Not signed in. Tap to sign in and sync']:s.error?['warn',s.error]:s.dirty?['busy',s.checked?'Saving…':'Checking…']:['ok','Updated '+(s.lastSync?ago(s.lastSync):'…')];
return `<button type="button" class="upd ${c}" id="upd"><span>${esc(t)}</span>${s.signedIn?svg('<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>'):''}</button>`}
const edge=(attr,c,l,sm,v)=>`<li><button ${attr} style="--c:${c}"><span class="el">${l}<small>${sm}</small></span><b class="num">${v}</b>${chev}</button></li>`;
const head=(t,tab)=>`<div class="shead"><h3>${t}</h3>${tab?`<button type="button" data-tab="${tab}">View all${chev}</button>`:''}</div>`;
function home(){
const T=totals(),pct=Math.max(0,Math.min(100,T.net/st.goal*100)),td=today(),L=st.limits,dS=sum(outOn(td)),m=td.slice(0,7),mS=sum(outM(m)),mI=sum(inM(m)),MNm=MN[+m.slice(5)-1];
const AL=alerts(),exp=T.gin-T.rec,owe=st.toPay.filter(x=>SEC.toPay.v(x)>0).length,pend=st.pending.filter(x=>!x.done);
const hr=new Date().getHours(),hello=hr<12?'Good morning':hr<17?'Good afternoon':'Good evening';
const wk=addDays(td,-((new Date(td+'T12:00').getDay()+6)%7)),wS=sum(st.spend.filter(x=>x.date>=wk&&x.date<=td));
const mL=mLimit(),dom=+td.slice(8),dim=daysIn(m),pace=mL*dom/dim,used=mL?Math.round(mS/mL*100):0;
const verdict=!mL?null:mS>mL?['red','Over limit']:mS>pace?['amber','Ahead of pace']:['green','On track'];
const have=ACCTS.filter(a=>st.accts[a]),got=st.cashIn.filter(x=>!x.got).length;
const recent=[...st.spend.map(x=>({...x,dir:'out'})).reverse(),...st.inc.map(x=>({...x,dir:'in'})).reverse()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
return `<div class="greet"><div class="av" aria-hidden="true">G</div><div><b>${hello}, George</b><span>${new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}</span></div></div>
<div class="hgrid"><div>
<section class="card bal"><span class="tl">Money I have</span><span class="big num">${have.length?fmt(have.reduce((s,a)=>s+st.accts[a].bal,0)):'Not set'}</span>
<ul class="edge">${ACCTS.map(a=>{const v=st.accts[a];return edge(`data-acct="${a}"`,ACOL[a],a,v?'As of '+dayLabel(v.at):'Tap to enter your balance',v?fmt(v.bal):'Not set')}).join('')}</ul>${updLine()}</section>
${head('Quick access')}<div class="qa" role="group" aria-label="Quick access">${QA.filter(([k])=>k!=='voice'||SR).map(([k,l,p])=>`<button type="button" data-qa="${k}"><i>${svg(p)}</i><span>${l}</span></button>`).join('')}</div>
${AL.length?`<button class="alert a-${AL[0][0]}" id="bell2"><span class="ai">${AL[0][0]==='green'?'✓':'!'}</span><span><b>${AL[0][1]}</b><small>${AL[0][2]}${AL.length>1?` · ${AL.length-1} more alert${AL.length>2?'s':''}`:''}</small></span></button>`:''}
${head(MNm+' so far','money')}<section class="card use"><button type="button" class="useTop" data-tab="${mL?'budget':'money'}">${donut(mL?[{v:Math.min(mS,mL),c:verdict[0]==='red'?'#e23b4e':verdict[0]==='amber'?'#e58a00':'#1fa055'},{v:Math.max(0,mL-mS),c:'var(--track)'}]:[{v:mS,c:'#e8566a'},{v:mI,c:'#2fbf5b'}],92,mL?`<b class="num">${used}%</b><span>used</span>`:'<span>in / out</span>',18)}
<span class="useTx"><span class="tl">Spent this month</span><span class="mid num">${fmt0(mS)}</span><span class="tm">${mL?(mS>mL?fmt0(mS-mL)+' over your ':fmt0(mL-mS)+' left of your ')+fmt0(mL)+' limit':'No monthly limit set yet'}</span>${verdict?`<span class="chip c-${verdict[0]}">${verdict[1]}</span>`:''}</span></button>
<div class="tri"><button type="button" data-day="${td}"><span>Today</span><b class="num ${L.day&&dS>L.day?'out':''}">${fmt0(dS)}</b></button><button type="button" data-week><span>This week</span><b class="num">${fmt0(wS)}</b></button><button type="button" data-tab="money"><span>Received</span><b class="num in">${fmt0(mI)}</b></button></div></section>
${billTile()}
</div><div>
${head('Balances')}<div class="duo"><button type="button" class="card cap" data-tab="cashIn" style="--c:#1f8f47"><span class="ch">To collect</span><span class="mid num">${fmt0(exp)}</span><span class="tm">${got} job${got===1?'':'s'} still to pay you<br>${fmt0(T.rec)} received</span></button>
<button type="button" class="card cap" data-tab="toPay" style="--c:#c62f43"><span class="ch">To pay</span><span class="mid num">${fmt0(tot('toPay'))}</span><span class="tm">${owe} still owed<br>${st.toPay.length-owe} paid in full</span></button></div>
<section class="tile hero"><span class="tl">Net balance · ${esc(st.month)}</span><span class="big num ${T.net<0?'neg':''}">${fmt0(T.net)}</span>
<button class="goal" id="goalBtn"><div class="gb"><i style="width:${pct}%"></i></div><div class="gt"><span>${Math.round(pct)}% of your ${fmt0(st.goal)} goal</span><span>${T.net>=st.goal?'Goal reached':fmt0(st.goal-Math.max(0,T.net))+' to go'}</span></div></button>
<div class="pair"><div><span>Gross cash in</span><b>${fmt0(T.gin)}</b></div><div><span>Total outflow</span><b>${fmt0(T.out)}</b></div></div></section>
${head('Plans and purchases')}<section class="card"><ul class="edge">
${edge('data-tab="equip"','#6a3fc9','Equipment',st.equip.length+' item'+(st.equip.length===1?'':'s'),fmt0(tot('equip')))}
${edge('data-tab="setup"','#c48a12','New setup','Framory · '+st.setup.length+' item'+(st.setup.length===1?'':'s'),fmt0(tot('setup')))}
${edge('data-tab="projects"','#7a5c24','Big projects',st.projects.map(x=>esc(x.name)).join(', ')||'None yet',fmt0(tot('projects')))}
${edge('data-tab="hold"','#8a93b8','On hold','Not counted in your balance',fmt0(tot('hold')))}
${edge('data-tab="pending"','#2f6fe0','Pending jobs',pend.length?esc(pend.slice(0,3).map(x=>x.client).join(', '))+(pend.length>3?'…':''):'All delivered',pend.length)}</ul></section>
${head('Recent money in and out','money')}${recent.length?`<ul class="list">${recent.map(x=>txRow(x,1)).join('')}</ul>`:'<div class="list"><p class="empty">Nothing logged yet. Tap the gold + to log money, or paste a MoMo or Access Bank alert.</p></div>'}
${readOnly?'':'<div class="btns"><button class="btn" id="goalBtn2">Change goal</button><button class="btn" id="month">Rename ledger month</button></div>'}</div></div>`;
}

const txRow=(x,day)=>{const d=day?dayLabel(x.date)+' · ':'';return x.dir==='out'
?`<li><button class="item" data-spend="${esc(x.id)}"><span class="ic" style="--c:${CAT[x.cat].c}">${CAT[x.cat].i||CAT[x.cat].l.slice(0,1)}</span><span class="n">${esc(x.note||CAT[x.cat].l)}</span><span class="a out">−${fmt(+x.amt||0)}</span><span class="m">${d}${CAT[x.cat].l} · ${esc(x.acct||'')}${x.over?' · over limit':''}</span></button></li>`
:`<li><button class="item" data-inc="${esc(x.id)}"><span class="ic" style="--c:#1f8f47">+</span><span class="n">${esc(x.note||INCL[x.src])}</span><span class="a in">+${fmt(+x.amt||0)}</span><span class="m">${d}${INCL[x.src]} · ${esc(x.acct||'')}</span></button></li>`};
function txList(items,emptyMsg){
if(!items.length)return `<div class="list"><p class="empty">${emptyMsg}</p></div>`;
const g={};items.forEach(x=>(g[x.date]=g[x.date]||[]).push(x));
return Object.keys(g).sort().reverse().map(d=>{const o=sum(g[d].filter(x=>x.dir==='out')),i=sum(g[d].filter(x=>x.dir==='in'));
return `<div class="group"><span>${dayLabel(d)}</span><span>${i?`<span class="in">+${fmt0(i)}</span> `:''}${o?`<span class="out">−${fmt0(o)}</span>`:''}</span></div><ul class="list">${g[d].map(x=>txRow(x)).join('')}</ul>`}).join('');
}
function moneyView(){
const L=st.limits,head=`<div class="lhead" style="align-items:center"><div><h2>Money in &amp; out</h2><p class="sub">${per==='month'?mLabel(vm):new Date(vd+'T12:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p></div><div class="mnav"><div class="seg" role="group" aria-label="Period"><button data-per="day" aria-pressed="${per==='day'}">Day</button><button data-per="month" aria-pressed="${per==='month'}">Month</button></div><button id="pPrev" aria-label="Previous">‹</button><button id="pNext" aria-label="Next">›</button></div></div>`;
const chips=`<div class="chips" role="group" aria-label="Filter"><button data-fil="" aria-pressed="${!fil}">All</button><button data-fil="in" aria-pressed="${fil==='in'}"><span class="dot" style="--c:#2fbf5b"></span>Money in</button><button data-fil="out" aria-pressed="${fil==='out'}"><span class="dot" style="--c:#e8566a"></span>Money out</button>${CATS.map(([k,l,c])=>`<button data-fil="${k}" aria-pressed="${fil===k}"><span class="dot" style="--c:${c}"></span>${l}</button>`).join('')}</div>`;
const filt=a=>a.filter(x=>!fil||(fil==='in'?x.dir==='in':fil==='out'?x.dir==='out':x.dir==='out'&&x.cat===fil));
if(per==='day'){
const o=outOn(vd),i=inOn(vd),oS=sum(o),iS=sum(i),cs=catSpend(o),items=filt([...o.map(x=>({...x,dir:'out'})),...i.map(x=>({...x,dir:'in'}))]);
return head+`<div class="kpis">
<div class="tile" style="${bg(L.day&&oS>L.day?'#7a1a2b':'#4a1520')}"><span class="tl">Spent</span><span class="tv num">${fmt0(oS)}</span><span class="tm">${o.length} payment${o.length===1?'':'s'}</span></div>
<div class="tile" style="background:#14532d;color:#fff"><span class="tl">Received</span><span class="tv num">${fmt0(iS)}</span><span class="tm">${i.length} payment${i.length===1?'':'s'}</span></div>
<div class="tile"><span class="tl">Net for the day</span><span class="tv num ${iS-oS<0?'out':'in'}">${fmt0(iS-oS)}</span><span class="tm">in minus out</span></div>
<div class="tile" style="${bg(!L.day?'var(--card)':oS>L.day?'#7a1a2b':oS>=L.day*.8?'#6b450b':'#173d27')}"><span class="tl">Daily limit</span><span class="tv num">${L.day?fmt0(Math.abs(L.day-oS)):'Not set'}</span><span class="tm">${L.day?(oS>L.day?'over the '+fmt0(L.day)+' limit':'left of '+fmt0(L.day)):'Set one in Limits'}</span>${L.day?`<div class="gb" style="margin-top:6px"><i style="width:${Math.min(100,oS/L.day*100)}%;--c:${oS>L.day?'#ff5a6e':'#5fe08a'}"></i></div>`:''}</div></div>
${o.length?`<div class="chart dcard" style="margin-bottom:14px">${donut(cs,120,`<b class="num">${fmt0(oS)}</b><span>spent</span>`)}<ul class="leg">${cs.filter(c=>c.v>0).sort((a,b)=>b.v-a.v).map(c=>`<li><span class="dot" style="--c:${c.c}"></span>${c.l}<b>${fmt0(c.v)}</b></li>`).join('')}</ul></div>`:''}
${chips}${txList(items,'Nothing logged for this day.')}`;
}
const o=outM(vm),i=inM(vm),oS=sum(o),iS=sum(i),days=daysIn(vm),po=Array(days).fill(0),pi=Array(days).fill(0);
o.forEach(x=>po[+x.date.slice(8,10)-1]+=+x.amt||0);i.forEach(x=>pi[+x.date.slice(8,10)-1]+=+x.amt||0);
const mx=Math.max(...po,...pi,L.day||0,1),tdi=vm===today().slice(0,7)?+today().slice(8,10):0,ML=mLimit(),cs=catSpend(o),used=cs.filter(c=>c.v>0).sort((a,b)=>b.v-a.v);
const rows=[];for(let d=days;d>=1;d--){if(po[d-1]||pi[d-1])rows.push(d)}
const items=filt([...o.map(x=>({...x,dir:'out'})),...i.map(x=>({...x,dir:'in'}))]);
return head+`<div class="kpis">
<div class="tile" style="background:#14532d;color:#fff"><span class="tl">Income</span><span class="tv num">${fmt0(iS)}</span><span class="tm">${i.length} payment${i.length===1?'':'s'} in</span></div>
<div class="tile" style="background:#4a1520;color:#fff"><span class="tl">Spending</span><span class="tv num">${fmt0(oS)}</span><span class="tm">${o.length} payment${o.length===1?'':'s'} out</span></div>
<div class="tile"><span class="tl">Net</span><span class="tv num ${iS-oS<0?'out':'in'}">${fmt0(iS-oS)}</span><span class="tm">${iS-oS<0?'spent more than received':'saved this month'}</span></div>
<div class="tile" style="${bg(!ML?'var(--card)':oS>ML?'#7a1a2b':oS>=ML*.85?'#6b450b':'#173d27')}"><span class="tl">Monthly limit</span><span class="tv num">${ML?fmt0(Math.abs(ML-oS)):'Not set'}</span><span class="tm">${ML?(oS>ML?'over '+fmt0(ML):'left of '+fmt0(ML)):'Set one in Limits'}</span>${ML?`<div class="gb" style="margin-top:6px"><i style="width:${Math.min(100,oS/ML*100)}%;--c:${oS>ML?'#ff5a6e':'#5fe08a'}"></i></div>`:''}</div></div>
<section class="chart"><div class="lg"><span><span class="dot" style="--c:#2fbf5b"></span>In</span><span><span class="dot" style="--c:#e8566a"></span>Out</span>${L.day?'<span>- - daily limit</span>':''}<span style="margin-left:auto">Tap a day to open it</span></div>
<div class="bars" role="img" aria-label="Daily money in and out for ${mLabel(vm)}">${po.map((v,k)=>`<button class="d ${k+1===tdi?'td':''}" data-day="${vm}-${pad(k+1)}" aria-label="${k+1} ${MN[+vm.slice(5)-1]}: in ${fmt0(pi[k])}, out ${fmt0(v)}"><i class="bi" style="height:${pi[k]/mx*100}%"></i><i class="bo" style="height:${v/mx*100}%"></i></button>`).join('')}${L.day?`<div class="lim" style="bottom:${L.day/mx*100}%"><span>${fmt0(L.day)}</span></div>`:''}</div>
<div class="bx"><span>1</span><span>${Math.ceil(days/2)}</span><span>${days}</span></div></section>
<div class="two-col"><section class="chart"><h3 style="margin:0 0 6px;font-size:16px">Day by day</h3>${rows.length?`<table class="days"><thead><tr><th>Day</th><th>In</th><th>Out</th><th>${L.day?'vs limit':''}</th></tr></thead><tbody>${rows.map(d=>{const ds=vm+'-'+pad(d),v=po[d-1];return `<tr data-day="${ds}"><td>${new Date(ds+'T12:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric'})}</td><td class="in">${pi[d-1]?fmt0(pi[d-1]):''}</td><td class="out">${v?fmt0(v):''}</td><td>${L.day&&v?(v>L.day?`<span class="pill p-red">+${fmt0(v-L.day)}</span>`:`<span class="pill p-green">${fmt0(L.day-v)} under</span>`):''}</td></tr>`}).join('')}</tbody></table>`:'<p class="sub">No activity this month yet.</p>'}</section>
<section class="chart dcard">${donut(cs,150,`<b class="num">${fmt0(oS)}</b><span>spent</span>`,16)}${used.length?`<ul class="leg">${used.slice(0,7).map(c=>`<li><span class="dot" style="--c:${c.c}"></span>${c.l}<b>${fmt0(c.v)}</b></li>`).join('')}</ul>`:'<p class="sub">Categories show once you log spending.</p>'}</section></div>
<h3 class="gh">All money in and out</h3>${chips}${txList(items,items.length||!(o.length||i.length)?'Nothing logged for '+mLabel(vm)+'. Tap the gold + to log money or paste an alert.':'Nothing matches this filter.')}`;
}

function budgetView(){
const L=st.limits,o=outM(vm),cs=catSpend(o),spent=sum(o),bud=budTotal(),ML=mLimit(),shown=cs.filter(c=>(st.budgets[c.k]||0)>0||c.v>0),dS=sum(outOn(today()));
const ring=ML?[{v:Math.min(spent,ML),c:spent>ML?'#e23b4e':'#e0a923'},{v:Math.max(0,ML-spent),c:'var(--track)'}]:[];
return `<div class="lhead" style="align-items:center"><div><h2>Limits &amp; budgets</h2><p class="sub">${mLabel(vm)}</p></div><div class="mnav"><button id="mPrev" aria-label="Previous month">‹</button><button id="mNext" aria-label="Next month">›</button></div></div>
<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
<div class="tile" style="${bg(L.day&&dS>L.day?'#7a1a2b':'#1d2b63')}"><span class="tl">Daily limit</span><span class="tv num">${L.day?fmt0(L.day):'Not set'}</span><span class="tm">${L.day?fmt0(dS)+' spent today':'Most you want to spend in a day'}</span></div>
<div class="tile" style="${bg(ML&&spent>ML?'#7a1a2b':'#1d2b63')}"><span class="tl">Monthly limit</span><span class="tv num">${ML?fmt0(ML):'Not set'}</span><span class="tm">${L.month?'Your own cap':bud?'Sum of category budgets':'Most you want to spend in a month'}</span></div>
<div class="tile" style="${bg(L.strict?'#5c1622':'var(--card)')}"><span class="tl">Strict mode</span><span class="tv num">${L.strict?'On':'Off'}</span><span class="tm">${L.strict?'The app stops you logging past a limit unless you give a reason':'Turn on to be stopped at your limits'}</span></div></div>
${readOnly?'':'<div class="btns" style="margin:-2px 0 16px"><button class="btn pri" id="editLim">Set limits</button><button class="btn" data-tab="bills">Bills &amp; subscriptions</button></div>'}
<section class="chart dcard" style="margin-bottom:14px;padding:22px">${donut(ring,170,ML?`<b class="num">${fmt0(spent)}</b><span>of ${fmt0(ML)}</span>`:`<b>No limit</b><span>yet</span>`,17)}
<div style="max-width:320px"><span class="tl">${ML?(spent<=ML?'You have':'You are over by'):'Know where it goes'}</span><span class="num" style="display:block;font-size:30px">${ML?fmt0(Math.abs(ML-spent)):''}</span><p class="sub">${ML?(spent<=ML?'left to spend this month.':'Look at the red tiles below.'):'Set a budget for each category and watch it fill as you spend.'}</p>${readOnly?'':`<div class="btns"><button class="btn" id="editBud">${bud?'Edit category budgets':'Set category budgets'}</button>${store.signedIn?'<button class="btn" id="askBud">Suggest budgets</button>':''}</div>`}</div></section>
${shown.length?`<div class="bgrid">${shown.map(c=>{const b=st.budgets[c.k]||0,over=b&&c.v>b;return `<button class="tile btile ${over?'over':''}" style="--c:${c.c}" data-bcat="${c.k}"><span class="tl">${c.l}</span><span class="tv num" style="font-size:22px">${fmt0(c.v)}</span><span class="tm">${b?(over?'Over by '+fmt0(c.v-b):fmt0(b-c.v)+' left of '+fmt0(b)):'No budget'}</span><span class="bb"><i style="width:${b?Math.min(100,c.v/b*100):0}%"></i></span></button>`}).join('')}</div>`:''}`;
}

/** Finished entries: jobs received, debts paid in full. They stay in the totals but sit in a closed section below the list. */
const isDone=(k,x)=>k==='cashIn'?!!x.got:k==='toPay'&&+x.total>0&&SEC.toPay.v(x)<=0;
let doneOpen=false;
function ledgerView(){const k=lsec;
return `<div class="chips">${ORDER.map(s=>`<button data-sec="${s}" aria-pressed="${s===k}">${SEC[s].t} <small style="opacity:.7">${st[s].filter(x=>!isDone(s,x)).length}</small></button>`).join('')}</div>${listHead(k)}<div id="lb">${listBody(k)}</div>${readOnly?'':`<div class="btns"><button class="btn pri" id="addRow">+ ${SEC[k].add}</button></div>`}`}
function listHead(k){const s=SEC[k];let right='';
if(k==='toPay'){const t=st.toPay.reduce((a,x)=>a+(+x.total||0),0),p=st.toPay.reduce((a,x)=>a+(+x.paid||0),0);right=`<div class="tot"><span>Remaining</span><b>${fmt0(t-p)}</b><span>Total ${fmt0(t)} · Paid ${fmt0(p)}</span></div>`}
else if(k==='pending')right=`<div class="tot"><span>Not yet delivered</span><b>${st.pending.filter(x=>!x.done).length}</b></div>`;
else if(k==='cashIn'){const t=tot(k),r=totals().rec;right=`<div class="tot"><span>Still to collect</span><b>${fmt0(t-r)}</b><span>Total ${fmt0(t)} · Received ${fmt0(r)}</span></div>`}
else right=`<div class="tot"><span>Total</span><b>${fmt0(tot(k))}</b></div>`;
return `<div class="lhead"><div><h2>${s.t}</h2><p class="sub">${s.sub}</p></div>${right}</div><input class="search" id="q" type="search" placeholder="Search ${s.t.toLowerCase()}…" value="${esc(q)}" aria-label="Search">`}
function row(k,x){const tk=k==='cashIn'||k==='pending',on=!!(k==='cashIn'?x.got:x.done);
const tick=tk?`<button class="tick" data-tick="${esc(x.id)}" aria-pressed="${on}" aria-label="${k==='cashIn'?'Received':'Delivered'}" ${readOnly?'disabled':''}><span>${on?'✓':''}</span></button>`:'';
let m='',a='';
if(k==='toPay'){const t=+x.total||0,p=+x.paid||0;m=`Paid ${fmt0(p)} of ${fmt0(t)}${x.note?' · '+esc(x.note):''}`;a=(t>0&&p>=t?'<span class="in">✓ Paid</span>':fmt0(t-p))+`<span class="pb"><i style="width:${t?Math.min(100,p/t*100):0}%"></i></span>`}
else if(k==='equip'||k==='hold'){m=`${+x.qty||0} × ${fmt0(+x.price||0)}${x.note?' · '+esc(x.note):''}`;a=fmt0(qv(x))}
else if(k==='pending'){m=esc(x.item||'')+(x.note?' · '+esc(x.note):'');a=x.done?'Delivered':'Pending'}
else{m=[k==='cashIn'&&x.got?'Received':'',esc(x.note||'')].filter(Boolean).join(' · ');a=fmt0(SEC[k].v(x))}
return `<li class="${k==='pending'&&x.done?'done':''}">${tick}<button class="item noic" data-edit="${esc(x.id)}"><span class="n">${esc(k==='pending'?x.client:x.name)}</span><span class="a">${a}</span>${m?`<span class="m">${m}</span>`:''}</button></li>`}
function listBody(k){const qq=q.trim().toLowerCase(),items=st[k].filter(x=>!qq||[x.name,x.client,x.note,x.item].join(' ').toLowerCase().includes(qq));
if(!st[k].length)return `<div class="list"><p class="empty">Nothing here yet.</p></div>`;
if(!items.length)return `<div class="list"><p class="empty">No match for “${esc(q)}”.</p></div>`;
if(k==='pending'){const g={};items.forEach(x=>(g[x.item||'Other']=g[x.item||'Other']||[]).push(x));return Object.keys(g).map(n=>`<div class="group">${esc(n)}s</div><ul class="list">${g[n].map(x=>row(k,x)).join('')}</ul>`).join('')}
if(k==='toPay'||k==='cashIn'){const pay=k==='toPay',done=items.filter(x=>isDone(k,x)),open_=items.filter(x=>!done.includes(x)),ul=a=>`<ul class="list">${a.map(x=>row(k,x)).join('')}</ul>`;
return (open_.length?ul(open_):'<div class="list"><p class="empty">Nothing left to '+(pay?'pay':'collect')+'.</p></div>')+(done.length?`<details class="fin" ${doneOpen||qq?'open':''}><summary><span>${pay?'Paid in full':'Received'} (${done.length})</span><span>${fmt0(done.reduce((a,x)=>a+(+(pay?x.total:x.amt)||0),0))}</span></summary>${ul(done)}</details>`:'')}
return `<ul class="list">${items.map(x=>row(k,x)).join('')}</ul>`}
function render(){
const nv=SEC[view]?'ledger':view==='bills'?'budget':view;
document.querySelectorAll('.bnav [data-tab]').forEach(b=>{if(b.dataset.tab===nv)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
$('plus').hidden=readOnly;
const AL=alerts(),n=AL.filter(a=>a[0]!=='green').length;$('badge').hidden=!n;$('badge').textContent=n;
if(mode==='loading'){$('main').innerHTML='<p class="sub">Loading your money…</p>';return}
$('main').innerHTML=view==='home'?home():view==='money'?moneyView():view==='budget'?budgetView():view==='bills'?billsView():ledgerView();
}
function go(v){if(v==='ledger')v=lsec;if(SEC[v])lsec=v;if(v!==view){q='';fil=''}view=v;try{history.replaceState(null,'','#'+v)}catch(_){}render();scrollTo({top:0})}

/* ---------- saving ---------- */
const clone=x=>JSON.parse(JSON.stringify(x));
function persist(){store.save(clone(st))}
function change(fn,msg){if(readOnly)return;const before=clone(st),was=itemIds(st);fn();const now=itemIds(st);
was.forEach(x=>{if(!now.has(x)&&!st.del.includes(x))st.del.push(x)});st.del=st.del.slice(-2000);undoSnap={before,after:clone(st)};persist();render();if(msg)toast(msg)}
/** A sync brought in changes from another device. Entries keep their identity, so a form that is open still saves to the right one. */
function adopt(d){const n=norm(d);['spend','inc','bills',...ORDER].forEach(k=>{const old=new Map(st[k].map(x=>[x.id,x]));
n[k]=n[k].map(x=>{const o=old.get(x.id);if(!o)return x;Object.keys(o).forEach(f=>delete o[f]);return Object.assign(o,x)})});st=n;
if(ed)stale=true;else if(document.activeElement?.id==='q')$('lb').innerHTML=listBody(lsec);else render()}
function toast(t,nu){$('toastT').textContent=t;$('undo').hidden=!!nu;$('toast').classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>$('toast').classList.remove('on'),5500)}
$('undo').onclick=()=>{if(!undoSnap)return;/* take back only this change, keeping anything another device added since */st=norm(mergeLedgers(clone(st),undoSnap.before,undoSnap.after));undoSnap=null;persist();render();$('toast').classList.remove('on')};
/** Update an account balance. Returns a mark for the entry, so deleting it later can put the money back (only while that balance still stands). */
function moveBal(acct,delta,bal,date){if(!ACCTS.includes(acct))return{};if(bal!=null&&isFinite(bal)){st.accts[acct]={bal:+bal,at:date||today(),v:uid()};return{}}const a=st.accts[acct];if(!a)return{};a.bal=Math.round((a.bal+delta)*100)/100;return{bv:a.v||'0'}}
function unBal(x,back){const a=st.accts[x.acct];if(a&&x.bv&&x.bv===(a.v||'0'))a.bal=Math.round((a.bal+back)*100)/100}

/* ---------- sheets ---------- */
function open(h){$('sheet').innerHTML=h;$('ov').classList.add('on');ed=true}
function close(){$('ov').classList.remove('on');ed=null;inboxIds=[];if(stale){stale=false;render()}}
const num=v=>{let s=String(v).toLowerCase().replace(/[,\s₵¢]|gh[sc]?/g,'');let k=1;if(s.endsWith('k')){k=1000;s=s.slice(0,-1)}const n=parseFloat(s)*k;return isFinite(n)?n:0};
const parse=t=>parseQuick(t,today());
const amtBox=x=>`<label class="amtBox"><span>GH₵</span><input name="amt" inputmode="decimal" placeholder="0" aria-label="Amount in cedis" value="${x?esc(x.amt):''}" autocomplete="off"></label>${x?'':`<div class="quick" role="group" aria-label="Quick amounts">${[10,20,50,100,200,500].map(n=>`<button type="button" data-amt="${n}">${n}</button>`).join('')}</div>`}`;
function logSheet(id,kind,initText){
const xo=id&&kind==='spent'?st.spend.find(i=>i.id===id):null,xi=id&&kind==='recv'?st.inc.find(i=>i.id===id):null,x=xo||xi;if(id&&!x)return;
let tab=kind||'spent',pending=null,found=[];
const draw=()=>{
const unpaid=st.cashIn.filter(i=>!i.got);
let body='';
if(tab==='spent')body=`${x?'':`<input class="smart" id="smart" placeholder="Type it: 50 fuel momo yesterday" autocomplete="off" aria-label="Quick log"><div class="understood" id="und" hidden></div>`}
${amtBox(xo)}<div class="fld"><span>Category</span><div class="cats" role="group" aria-label="Category">${CATS.map(([k,l,c,i])=>`<button type="button" data-cat="${k}" style="--c:${c}"><i>${i||l.slice(0,1)}</i>${l}</button>`).join('')}</div></div>
<div class="two"><label class="fld"><span>Paid from</span><select name="acct">${ACCTS.map(a=>`<option ${(xo?xo.acct:'MoMo')===a?'selected':''}>${a}</option>`).join('')}</select></label>
<label class="fld"><span>Date</span><input name="date" type="date" value="${xo?esc(xo.date):today()}"></label></div>
<select name="cat" hidden aria-hidden="true">${CATS.map(([k,l])=>`<option value="${k}" ${(xo?xo.cat:'other')===k?'selected':''}>${l}</option>`).join('')}</select>
<label class="fld"><span>What for</span><input name="note" value="${xo?esc(xo.note||''):''}" autocomplete="off" placeholder="e.g. Fuel to Tongo"></label>`;
else if(tab==='recv')body=`${amtBox(xi)}<label class="fld"><span>Type of income</span><select name="src">${INC.map(([k,l])=>`<option value="${k}" ${(xi?xi.src:'job')===k?'selected':''}>${l}</option>`).join('')}</select></label>
${!xi&&unpaid.length?`<label class="fld"><span>Is this for a job in your Cash in list?</span><select name="job"><option value="">No / not listed</option>${unpaid.map(i=>`<option value="${esc(i.id)}">${esc(i.name)} · ${fmt0(+i.amt||0)}</option>`).join('')}</select></label>`:''}
<div class="two"><label class="fld"><span>Received into</span><select name="acct">${ACCTS.map(a=>`<option ${(xi?xi.acct:'MoMo')===a?'selected':''}>${a}</option>`).join('')}</select></label>
<label class="fld"><span>Date</span><input name="date" type="date" value="${xi?esc(xi.date):today()}"></label></div>
<label class="fld"><span>From / what for</span><input name="note" value="${xi?esc(xi.note||''):''}" autocomplete="off" placeholder="e.g. Client balance"></label>`;
else body=`<p class="sub" style="margin-top:12px">Open the MoMo or Access Bank SMS in Messages, copy it, and paste it here. You can paste several at once. Money out is subtracted, money in is added, and your account balance is updated from the alert.</p>
<textarea id="alertTx" rows="5" placeholder="Paste the alert message here" style="margin-top:10px">${esc(initText||'')}</textarea><div id="prev"></div>`;
open(`<h2 id="shT">${x?(xo?'Edit spending':'Edit income'):'Log money'}</h2>
${x?'':`<div class="seg" role="group"><button type="button" data-k="spent" aria-pressed="${tab==='spent'}">Spent</button><button type="button" data-k="recv" aria-pressed="${tab==='recv'}">Received</button><button type="button" data-k="alert" aria-pressed="${tab==='alert'}">Paste alert</button></div>`}
<form id="fm" novalidate>${body}<div id="stopBox"></div><div class="err" id="er"></div><div class="btns" id="acts"><button class="btn pri" type="submit">${x?'Save':tab==='alert'?'Add these':'Add'}</button><button class="btn" type="button" id="cx">Cancel</button>${x?'<button class="btn del" type="button" id="rm">Delete</button>':''}</div></form>`);
const fm=$('fm');
$('sheet').querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{tab=b.dataset.k;draw()});
$('cx').onclick=close;
const mark=()=>$('sheet').querySelectorAll('[data-cat]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cat===fm.elements.cat.value)));mark();
$('sheet').querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{fm.elements.cat.value=b.dataset.cat;mark()});
$('sheet').querySelectorAll('[data-amt]').forEach(b=>b.onclick=()=>{fm.elements.amt.value=b.dataset.amt});
if(fm.elements.job)fm.elements.job.onchange=()=>{const it=st.cashIn.find(i=>i.id===fm.elements.job.value);if(it){fm.elements.amt.value=it.amt;fm.elements.note.value=it.name;fm.elements.src.value='job'}};
if($('smart')){const sm=$('smart');setTimeout(()=>sm.focus(),60);sm.oninput=()=>{const r=parse(sm.value);
if(r.amt!=null)fm.elements.amt.value=r.amt;if(r.acct)fm.elements.acct.value=r.acct;if(r.cat)fm.elements.cat.value=r.cat;if(r.date)fm.elements.date.value=r.date;fm.elements.note.value=r.note||'';mark();
const u=$('und');u.hidden=!sm.value.trim();u.innerHTML='Understood: '+[r.amt!=null?fmt(r.amt):'amount?',CAT[r.cat||fm.elements.cat.value].l,fm.elements.acct.value,dayLabel(fm.elements.date.value)].map(v=>`<span>${esc(v)}</span>`).join('')}}
if($('alertTx')){const ta=$('alertTx');const pv=()=>{found=parseAlerts(ta.value,{seen:[...st.seen,...st.spend.map(x=>x.k),...st.inc.map(x=>x.k)].filter(Boolean),today:today()});$('prev').innerHTML=found.length?`<ul class="prev">${found.map((r,j)=>`<li><input type="checkbox" data-pi="${j}" ${r.dup?'':'checked'} aria-label="Include"><span>${esc(r.note)}<br><small style="color:var(--mute)">${r.acct} · ${dayLabel(r.date)}${r.dup?' · already logged':''}</small></span><span class="pa ${r.dir}">${r.dir==='in'?'+':'−'}${fmt(r.amt).replace('−','')}</span>
<span class="pm">${r.fee?`Fee/e-levy ${fmt(r.fee)} also logged · `:''}${r.bal!=null?`New ${r.acct} balance ${fmt(r.bal)}`:''}</span>
<select data-pc="${j}" aria-label="Type">${r.dir==='in'?INC.map(([k,l])=>`<option value="in:${k}" ${r.src===k?'selected':''}>Money in · ${l}</option>`).join('')+`<option value="out:other">Actually money out</option>`:CATS.map(([k,l])=>`<option value="out:${k}" ${r.cat===k?'selected':''}>Money out · ${l}</option>`).join('')+`<option value="in:other">Actually money in</option>`}</select></li>`).join('')}</ul>`:(ta.value.trim()?'<p class="err">I couldn’t find an amount in that message. Check it’s the full alert, or log it with Spent / Received.</p>':'')};
ta.oninput=pv;pv();setTimeout(()=>ta.focus(),60)}
if($('rm'))$('rm').onclick=()=>{change(()=>{if(xo){unBal(xo,+xo.amt||0);st.spend=st.spend.filter(i=>i.id!==id)}else{unBal(xi,-(+xi.amt||0));st.inc=st.inc.filter(i=>i.id!==id)}},'Deleted');close()};
const commitSpend=(o,over,reason)=>{const wasBal=xo&&xo.bv;change(()=>{if(xo){unBal(xo,+xo.amt||0);delete xo.bv;Object.assign(xo,o,wasBal?moveBal(o.acct,-o.amt):{})}else{st.spend.push({id:uid(),...o,...(over?{over:true,reason}:{}),...moveBal(o.acct,-o.amt)})}},xo?'Saved':fmt(o.amt)+' logged · '+CAT[o.cat].l+(over?' · over limit':''));
if(!xo){vm=o.date.slice(0,7);vd=o.date}close()};
fm.onsubmit=e=>{e.preventDefault();$('er').textContent='';
if(tab==='alert'){const chosen=found.map((r,j)=>({r,on:fm.querySelector(`[data-pi="${j}"]`)?.checked,t:fm.querySelector(`[data-pc="${j}"]`)?.value})).filter(c=>c.on);
if(!chosen.length){$('er').textContent=found.length?'Tick at least one alert.':'Paste an alert first.';return}
let ni=0,no=0;change(()=>{chosen.forEach(({r,t})=>{const [d,k]=(t||'out:other').split(':');
if(d==='in'){st.inc.push({id:uid(),k:r.key,amt:r.amt,acct:r.acct,src:INCL[k]?k:'other',note:r.note,date:r.date});ni+=r.amt;moveBal(r.acct,r.amt,r.bal,r.date)}
else{st.spend.push({id:uid(),k:r.key,amt:r.amt,acct:r.acct,cat:CAT[k]?k:'other',note:r.note,date:r.date});no+=r.amt;if(r.fee)st.spend.push({id:uid(),k:r.key+':fee',amt:r.fee,acct:r.acct,cat:'fees',note:'Fee / e-levy · '+r.note,date:r.date});moveBal(r.acct,-(r.amt+r.fee),r.bal,r.date)}
if(!st.seen.includes(r.key))st.seen.push(r.key)});st.seen=st.seen.slice(-600)});if(inboxIds.length){store.markInbox(inboxIds);inboxIds=[];refreshInboxBadge(0)}toast(`Added ${chosen.length} alert${chosen.length>1?'s':''}${ni?' · +'+fmt0(ni):''}${no?' · −'+fmt0(no):''}`);close();return}
const a=num(fm.elements.amt.value);if(a<=0){$('er').textContent='Enter the amount.';return}
if(tab==='recv'){const o={amt:a,acct:fm.elements.acct.value,src:fm.elements.src.value,note:fm.elements.note.value.trim(),date:fm.elements.date.value||today()};const job=fm.elements.job?.value;
change(()=>{if(xi){const wasBal=xi.bv;unBal(xi,-(+xi.amt||0));delete xi.bv;Object.assign(xi,o,wasBal?moveBal(o.acct,a):{})}else{st.inc.push({id:uid(),...o,...moveBal(o.acct,a)});if(job){const it=st.cashIn.find(i=>i.id===job);if(it)it.got=true}}},xi?'Saved':'+'+fmt(a)+' received');if(!xi){vm=o.date.slice(0,7);vd=o.date}close();return}
const o={amt:a,acct:fm.elements.acct.value,cat:fm.elements.cat.value,note:fm.elements.note.value.trim(),date:fm.elements.date.value||today()};
const extra=xo?Math.max(0,a-(+xo.amt||0)):a,overs=extra>0?limitCheck(extra,o.date,o.cat):[];
if(overs.length&&st.limits.strict){
$('stopBox').innerHTML=`<div class="stop"><b>Stop. This goes past your limit.</b>Logging ${fmt0(a)} takes you over ${overs.join(', and ')}. Strict mode is on.<label class="fld"><span>If you really must, say why</span><input id="why" autocomplete="off" placeholder="e.g. Emergency fuel for a paid job"></label></div>`;
$('acts').innerHTML=`<button class="btn pri" type="button" id="dont">Don’t spend it</button><button class="btn red" type="button" id="anyway">Log anyway</button>`;
$('dont').onclick=()=>{close();toast('Good call. Limit kept.',1)};
$('anyway').onclick=()=>{const w=$('why').value.trim();if(w.length<3){$('er').textContent='Write a short reason to go past your limit.';return}commitSpend(o,true,w)};return}
commitSpend(o,overs.length>0,'');if(overs.length)setTimeout(()=>toast('Heads up: that took you over '+overs[0].replace(/ \(by.*/,'')),300)};
};
draw();
}
function limitsSheet(){const L=st.limits;
open(`<h2 id="shT">Set your limits</h2><p class="sub">The app warns you at 80% and tells you when you’re over or under pace.</p><form id="fm">
<div class="two"><label class="fld"><span>Daily spending limit (GH₵)</span><input name="day" inputmode="decimal" value="${L.day||''}" placeholder="e.g. 300" autocomplete="off"></label>
<label class="fld"><span>Monthly spending limit (GH₵)</span><input name="month" inputmode="decimal" value="${L.month||''}" placeholder="${budTotal()?'Budgets total '+budTotal():'e.g. 6000'}" autocomplete="off"></label></div>
<label class="chk"><input type="checkbox" name="strict" ${L.strict?'checked':''}><span><b>Strict mode</b><br><small style="color:var(--mute)">Stop me when a payment would go past a limit. I must give a reason to log it anyway.</small></span></label>
<p class="sub" style="margin-top:10px">Leave a box empty for no limit. If the monthly box is empty, your category budgets add up to the monthly limit.</p>
<div class="err" id="er"></div><div class="btns"><button class="btn pri">Save limits</button><button class="btn" type="button" id="cx">Cancel</button></div></form>`);
$('cx').onclick=close;$('fm').onsubmit=e=>{e.preventDefault();const f=$('fm').elements;change(()=>st.limits={day:num(f.day.value),month:num(f.month.value),strict:f.strict.checked},'Limits saved');close()}}
function budgetSheet(pre){
const draw=()=>{const t=CATS.reduce((s,[k])=>s+num($('b_'+k)?.value||0),0);$('bt').textContent=fmt0(t)};
open(`<h2 id="shT">Set a monthly budget</h2><p class="sub">${pre?'Suggested from your spending. Adjust before saving.':'Start with what you usually spend. You can change it any time.'}</p><p class="num" id="bt" style="font-size:34px;margin:10px 0 4px"></p><p class="sub" style="margin-bottom:8px">a month</p>
<form id="fm">${CATS.map(([k,l,c])=>`<div class="step"><label for="b_${k}"><span class="dot" style="--c:${c}"></span>${l}</label><div class="sc"><button type="button" data-st="${k}" data-d="-50" aria-label="Less for ${l}">−</button><input id="b_${k}" inputmode="decimal" value="${Math.round((pre&&pre[k]!=null?pre[k]:st.budgets[k])||0)}"><button type="button" data-st="${k}" data-d="50" aria-label="More for ${l}">+</button></div></div>`).join('')}
<div class="btns"><button class="btn pri">Save budget</button><button class="btn" type="button" id="cx">Cancel</button></div></form>`);
draw();$('fm').oninput=draw;$('cx').onclick=close;
$('fm').querySelectorAll('[data-st]').forEach(b=>b.onclick=()=>{const i=$('b_'+b.dataset.st);i.value=Math.max(0,num(i.value)+ +b.dataset.d);draw()});
$('fm').onsubmit=e=>{e.preventDefault();change(()=>{const o={};CATS.forEach(([k])=>{const v=num($('b_'+k).value);if(v>0)o[k]=v});st.budgets=o},'Budget saved');close()}}
function oneField(title,label,val,save,hint){
open(`<h2 id="shT">${title}</h2>${hint?`<p class="sub">${hint}</p>`:''}<form id="fm"><label class="fld"><span>${label}</span><input name="v" value="${esc(val)}" autocomplete="off"></label><div class="err" id="er"></div><div class="btns"><button class="btn pri">Save</button><button class="btn" type="button" id="cx">Cancel</button></div></form>`);
$('cx').onclick=close;setTimeout(()=>$('fm').elements.v.focus(),60);
$('fm').onsubmit=e=>{e.preventDefault();const v=$('fm').elements.v.value.trim();if(!v){$('er').textContent='Please fill this in.';return}if(save(v)!==false)close()}}
function alertsSheet(){const A=alerts();
open(`<h2 id="shT">Alerts</h2><p class="sub" style="margin-bottom:12px">Checked against your limits and budgets every time you log money.</p>${A.length?A.map(alertHtml).join(''):`<div class="alert a-green"><span class="ai">✓</span><span><b>All clear</b><small>${st.limits.day||mLimit()?'You’re within your limits.':'Set a daily or monthly limit to get over and under spending alerts.'}</small></span></div>`}
<div class="btns">${readOnly?'':'<button class="btn pri" id="toLim">Set limits</button>'}<button class="btn" id="cx">Close</button></div>`);
$('cx').onclick=close;if($('toLim'))$('toLim').onclick=()=>{close();limitsSheet()}}
function openEd(k,id){
const x=id?st[k].find(i=>i.id===id):null;if(id&&!x)return;
const s=SEC[k],v=x||{qty:k==='equip'||k==='hold'?1:''};
let h=`<h2 id="shT">${x?'Edit entry':s.add}</h2><p class="sub">${s.t}</p><form id="fm" novalidate>`;
if(k==='toPay'&&x&&!readOnly&&s.v(x)>0)h+=`<div class="payBox"><span class="tl">Still to pay</span><span class="mid num">${fmt0(s.v(x))}</span><button type="button" class="btn pri" id="payAll">Paid in full</button>
<div class="two"><label class="fld"><span>I paid (GH₵)</span><div class="pay"><input id="payAmt" inputmode="decimal" placeholder="e.g. 500" autocomplete="off"><button type="button" class="btn" id="payGo">Add</button></div></label>
<label class="fld"><span>Or what is left (GH₵)</span><div class="pay"><input id="leftAmt" inputmode="decimal" placeholder="e.g. 300" autocomplete="off"><button type="button" class="btn" id="leftGo">Set</button></div></label></div></div>`;
s.f.forEach(([f,l,t,o])=>{h+=`<label class="fld"><span>${l}</span>`+(t==='select'?`<select name="${f}" ${readOnly?'disabled':''}>${o.map(p=>`<option ${v[f]===p?'selected':''}>${p}</option>`).join('')}</select>`:`<input name="${f}" ${t==='num'?'inputmode="decimal"':''} value="${esc(v[f]??'')}" ${readOnly?'readonly':''} autocomplete="off">`)+`</label>`});
if(k==='cashIn')h+=`<label class="chk"><input type="checkbox" name="got" ${v.got?'checked':''} ${readOnly?'disabled':''}>Received</label>`;
if(k==='pending')h+=`<label class="chk"><input type="checkbox" name="done" ${v.done?'checked':''} ${readOnly?'disabled':''}>Delivered</label>`;
if(s.v)h+=`<div class="calc" id="calc"></div>`;
h+=`<div class="err" id="er"></div><div class="btns">${readOnly?'':'<button class="btn pri" type="submit">Save</button>'}<button class="btn" type="button" id="cx">${readOnly?'Close':'Cancel'}</button>`;
if(x&&!readOnly){if(k==='hold')h+=`<button class="btn" type="button" id="mv">Move to Equipment</button>`;if(k==='equip')h+=`<button class="btn" type="button" id="mv">Put on hold</button>`;h+=`<button class="btn del" type="button" id="rm">Delete</button>`}
open(h+`</div></form>`);
const fm=$('fm'),calc=()=>{if(!$('calc'))return;const o={};s.f.forEach(([f,,t])=>o[f]=t==='num'?num(fm.elements[f].value):fm.elements[f].value);$('calc').textContent=(k==='toPay'?'Remaining: ':k==='equip'||k==='hold'?'Line total: ':'Amount: ')+fmt0(s.v(o))};
calc();fm.oninput=calc;const first=fm.querySelector('input,select');if(first&&!readOnly&&!x)setTimeout(()=>first.focus(),60);
fm.onsubmit=e=>{e.preventDefault();if(readOnly)return close();
const o={};s.f.forEach(([f,,t])=>{const raw=fm.elements[f].value.trim();o[f]=t==='num'?num(raw):raw});
if(!(k==='pending'?o.client:o.name)){$('er').textContent='Please enter a name.';return}
if(k==='toPay'&&o.paid>o.total&&o.total>0){$('er').textContent='Paid is more than the total. Check the amounts.';return}
if(k==='cashIn')o.got=fm.elements.got.checked;if(k==='pending')o.done=fm.elements.done.checked;
change(()=>{const it=x&&st[k].find(i=>i.id===id);if(it)Object.assign(it,o);else st[k].push({id:uid(),...o})},x?'Saved':'Added');close()};
$('cx').onclick=close;
if($('rm'))$('rm').onclick=()=>{change(()=>{st[k]=st[k].filter(i=>i.id!==id)},'Deleted');close()};
if($('mv'))$('mv').onclick=()=>{const to=k==='hold'?'equip':'hold';change(()=>{const it=st[k].find(i=>i.id===id);st[k]=st[k].filter(i=>i.id!==id);st[to].push(it)},k==='hold'?'Moved to Equipment':'Put on hold');close()};
const setPaid=(p,msg)=>{change(()=>{const it=st.toPay.find(i=>i.id===id);if(it)it.paid=Math.round(p*100)/100},msg);close()},bad=m=>{$('er').textContent=m;$('er').scrollIntoView({block:'nearest'})};
if($('payAll')){const total=+x.total||0,was=+x.paid||0;$('payAll').onclick=()=>setPaid(total,x.name+' paid in full');
$('payGo').onclick=()=>{const a=num($('payAmt').value);if(a<=0)return bad('Enter the amount you paid.');if(was+a>total)return bad('That is more than the '+fmt0(total-was)+' still to pay.');setPaid(was+a,'Payment of '+fmt0(a)+' recorded')};
$('leftGo').onclick=()=>{const t=$('leftAmt').value.trim(),a=num(t);if(!t||a<0||a>total)return bad('Enter what is still left to pay, up to '+fmt0(total)+'.');setPaid(total-a,a?fmt0(a)+' still to pay':x.name+' paid in full')}}}

/* ---------- Ask (like Tiles AI) ---------- */
function snapshot(){const h=hideAmts;hideAmts=false;try{return snapshotRaw()}finally{hideAmts=h}}
function snapshotRaw(){const m=today().slice(0,7),pm=shiftM(m,-1),T=totals();
const cat=mm=>Object.fromEntries(catSpend(outM(mm)).filter(c=>c.v>0).map(c=>[c.l,Math.round(c.v)]));
return {today:today(),currency:'GHS',ledger:{grossCashIn:T.gin,received:T.rec,toPayRemaining:tot('toPay'),equipment:tot('equip'),newSetup:tot('setup'),netBalance:T.net,goal:st.goal,biggestDebts:st.toPay.filter(x=>SEC.toPay.v(x)>0).sort((a,b)=>SEC.toPay.v(b)-SEC.toPay.v(a)).slice(0,6).map(x=>[x.name,SEC.toPay.v(x)])},
accounts:Object.fromEntries(Object.entries(st.accts).map(([k,v])=>[k,v.bal])),limits:{daily:st.limits.day,monthly:mLimit(),strict:st.limits.strict},budgets:Object.fromEntries(Object.entries(st.budgets).map(([k,v])=>[CAT[k].l,v])),
thisMonth:{income:sum(inM(m)),spending:sum(outM(m)),byCategory:cat(m),todaySpent:sum(outOn(today()))},lastMonth:{income:sum(inM(pm)),spending:sum(outM(pm)),byCategory:cat(pm)},
alerts:alerts().map(a=>a[1]+': '+a[2]),
billsThisMonth:billRows(st.bills,m,st.spend,today()).map(r=>({name:r.b.name,category:CAT[r.b.cat].l,amount:r.amt,due:r.date,status:r.state==='found'?'paid':r.state,from:r.b.acct,amountVaries:!!r.b.est})),subscriptionsPerYear:billSummary(billRows(st.bills,m,st.spend,today())).subsYear,
lists:{stillExpectedFromClients:st.cashIn.filter(x=>!x.got).map(x=>[x.name,+x.amt||0,x.note||'']),receivedFromClients:st.cashIn.filter(x=>x.got).map(x=>[x.name,+x.amt||0]),
toPayStillOwed:st.toPay.filter(x=>SEC.toPay.v(x)>0).map(x=>({to:x.name,total:+x.total||0,paid:+x.paid||0,remaining:SEC.toPay.v(x)})),
onHoldPurchases:st.hold.map(x=>[x.name,SEC.hold.v(x)]),equipment:st.equip.map(x=>[x.name,SEC.equip.v(x),x.note||'']),newSetup:st.setup.map(x=>[x.name,+x.amt||0]),bigProjects:st.projects.map(x=>[x.name,+x.amt||0]),
pendingJobsNotDelivered:st.pending.filter(x=>!x.done).map(x=>[x.client,x.item,x.note||''])},recent:[...st.spend.map(x=>['out',x.date,x.amt,CAT[x.cat].l,x.note||'']),...st.inc.map(x=>['in',x.date,x.amt,INCL[x.src],x.note||''])].sort((a,b)=>b[1].localeCompare(a[1])).slice(0,60)}}
let askCtl=null;
function askSheet(preset,opt={}){
open(`<h2 id="shT">Ask about your money</h2><p class="sub">Answers use only the figures in this app.</p>
<div class="chips" style="margin-top:12px;flex-wrap:wrap">${['Where did my money go this month?','Am I overspending?','How can I reach my goal faster?','Which debts should I pay first?'].map(s=>`<button type="button" data-ask="${esc(s)}">${s}</button>`).join('')}</div>
<form id="fm"><input class="smart" name="q" placeholder="Ask anything, e.g. How much did I spend on fuel?" autocomplete="off" aria-label="Question"><div class="answer" id="ans" aria-live="polite" hidden></div>
<div class="err" id="er"></div><div class="btns"><button class="btn pri">Ask</button>${SR?`<button class="btn" type="button" id="askMic">${MIC} Speak</button>`:''}${TTS?`<button class="btn" type="button" id="say" hidden>Read aloud</button>`:''}<button class="btn" type="button" id="cx">Close</button></div></form>`);
const run=async qq=>{if(!qq)return;const A=$('ans');A.hidden=false;A.textContent='Thinking…';$('er').textContent='';askCtl?.abort();askCtl=new AbortController();
const prompt=`You are the money assistant inside JOsei Money, a personal and business money app for George, a photographer and media business owner in Bolgatanga, Ghana. Amounts are Ghana cedis (write them as GH₵). Answer his question using ONLY this data. Meanings: "stillExpectedFromClients" is money clients still owe him (pending money); "toPayStillOwed" is what he still owes others; "onHoldPurchases" are paused purchases not counted in his balance; "pendingJobsNotDelivered" are photobooks/frames he still has to deliver (no cash value); "netBalance" = gross cash in minus to-pay, equipment and new setup. For "am I overspending" compare spending with his limits, budgets and income, and mention the alerts. When he asks what is pending, on hold or owed, list each item with its amount and give the total. Be direct and practical, plain text, short lines or simple "- " bullets, no markdown headings or tables, under 200 words. If the data cannot answer it, say what he should log first.\n\nDATA:\n${JSON.stringify(snapshot())}\n\nQUESTION: ${qq}`;
try{const r=await store.ask({mode:'ask',prompt});if(askCtl.signal.aborted)return;A.textContent=(r&&r.text)||'No answer.';if($('say'))$('say').hidden=false;if(opt.speak)speak(A.textContent)}
catch(e){A.textContent='';A.hidden=true;$('er').textContent=askError(e)}};
$('sheet').querySelectorAll('[data-ask]').forEach(b=>b.onclick=()=>{$('fm').elements.q.value=b.dataset.ask;run(b.dataset.ask)});
$('cx').onclick=()=>{askCtl?.abort();hush();close()};$('fm').onsubmit=e=>{e.preventDefault();run($('fm').elements.q.value.trim())};
if($('say'))$('say').onclick=()=>speak($('ans').textContent);
if($('askMic'))$('askMic').onclick=()=>listen(t=>{$('fm').elements.q.value=t},t=>{opt.speak=true;$('fm').elements.q.value=t;run(t)});
if(preset){$('fm').elements.q.value=preset;run(preset)}else setTimeout(()=>$('fm').elements.q.focus(),60)}

/* ---------- Bills & subscriptions (light, water, gas, DStv, Netflix, rent…) ---------- */
const BST={paid:'green',found:'green',overdue:'red',soon:'amber',upcoming:''};
function billTile(){const td=today(),S=billSummary(billRows(st.bills,td.slice(0,7),st.spend,td));
if(!st.bills.length)return readOnly?'':`<button class="tile left" data-tab="bills"><span class="lrow"><span class="tl">Bills &amp; subscriptions</span><span class="chip c-green">New</span></span><span class="tm">Add your light, water, gas, DStv, Netflix and rent. See what’s due and what’s paid, with every bill counted once.</span></button>`;
const n=S.next,ch=S.overdue?['red',S.overdue+' overdue']:S.soon?['amber',S.soon+' due soon']:S.left?['green','On track']:['green','All paid'];
return `<button class="tile left" data-tab="bills"><span class="lrow"><span class="tl">Bills &amp; subscriptions · ${MN[+td.slice(5,7)-1]}</span><span class="chip c-${ch[0]}">${ch[1]}</span></span><span class="big num">${fmt0(S.left)}</span><span class="tm">still to pay · ${fmt0(S.paid)} paid of ${fmt0(S.total)}${n?` · next: ${esc(n.b.name)} ${whenText(n.days)}`:''}</span><div class="gb"><i style="width:${S.total?Math.min(100,S.paid/S.total*100):0}%;--c:#5fe08a"></i></div></button>`}
function billsView(){
const cur=vm===today().slice(0,7),rows=billRows(st.bills,vm,st.spend,today()),S=billSummary(rows);
const isDone=r=>r.state==='paid'||r.state==='found';
const open_=rows.filter(r=>!isDone(r)).sort((a,b)=>a.days-b.days),done=rows.filter(isDone).sort((a,b)=>a.date.localeCompare(b.date));
const have=new Set(st.bills.map(b=>b.name.toLowerCase())),presets=BILL_PRESETS.map((p,i)=>[p,i]).filter(([p])=>!have.has(p[0].toLowerCase()));
const li=r=>{const c=CAT[r.b.cat]||CAT.other,d=isDone(r);
const meta=[d?'Paid '+dayLabel(r.paidOn||r.date)+(r.state==='found'?' · found in your spending':''):(r.state==='overdue'?'<span class="out">Overdue</span> · ':'')+'Due '+dayLabel(r.date)+(cur?' · '+whenText(r.days):''),esc(r.b.acct),!d&&r.b.est?'Estimate':''].filter(Boolean).join(' · ');
return `<li><button class="item" data-bill="${esc(r.b.id)}"><span class="ic" style="--c:${c.c}">${c.i}</span><span class="n">${esc(r.b.name)}</span><span class="a">${fmt(r.amt)}</span><span class="m">${meta}</span></button><button class="bst chip ${BST[r.state]?'c-'+BST[r.state]:''}" data-bpay="${esc(r.b.id)}" ${readOnly?'disabled':''}>${d?'✓ Paid':'Pay'}</button></li>`};
return `<div class="lhead" style="align-items:center"><div><h2>Bills &amp; subscriptions</h2><p class="sub">${mLabel(vm)}</p></div><div class="mnav"><button id="mPrev" aria-label="Previous month">‹</button><button id="mNext" aria-label="Next month">›</button></div></div>
${st.bills.length?`<div class="strip"><div><span>This month</span><b class="num">${fmt0(S.total)}</b></div><div><span>Paid</span><b class="num in">${fmt0(S.paid)}</b></div><div><span>Still to pay</span><b class="num ${S.overdue?'out':''}">${fmt0(S.left)}</b></div><div><span>Subscriptions a year</span><b class="num">${fmt0(S.subsYear)}</b></div></div>
<div class="gb bbar"><i style="width:${S.total?Math.min(100,S.paid/S.total*100):0}%;--c:#5fe08a"></i></div>
${open_.length?`<h3 class="gh">To pay</h3><ul class="list">${open_.map(li).join('')}</ul>`:''}${done.length?`<h3 class="gh">Paid</h3><ul class="list">${done.map(li).join('')}</ul>`:''}
<p class="sub" style="margin-top:12px">A bill ticks itself off when its payment shows up in your spending (from a MoMo or bank alert, or logged by you), so it’s never counted twice.${S.subsMonth?` Subscriptions cost you ${fmt0(S.subsMonth)} a month. Cancel any you don’t use.`:''}</p>`
:`<div class="list"><p class="empty">No bills yet. Add your light, water, gas and subscriptions to see what’s due each month and what’s paid.</p></div>`}
${readOnly?'':`<div class="btns"><button class="btn pri" id="addBill">+ Add a bill</button></div>${presets.length?`<h3 class="gh">Quick add</h3><div class="chips wrap">${presets.map(([p,i])=>`<button data-preset="${i}">${CAT[p[1]].i} ${esc(p[0])}</button>`).join('')}</div>`:''}`}`}
function billSheet(id,pi){const x=id?st.bills.find(b=>b.id===id):null;if(id&&!x)return;
const p=pi!=null?BILL_PRESETS[pi]:null,v=x||(p?{name:p[0],cat:p[1],amt:p[2],due:p[3],est:p[4],match:p[5],acct:'MoMo'}:{cat:'utilities',due:1,acct:'MoMo',est:false});
open(`<h2 id="shT">${x?'Edit bill':'Add a bill'}</h2><p class="sub">A bill or subscription you pay every month.${p?' Change the amount and day to match yours.':''}</p><form id="fm" novalidate>
<label class="fld"><span>Name</span><input name="name" value="${esc(v.name||'')}" placeholder="e.g. ECG light" autocomplete="off"></label>
<div class="two"><label class="fld"><span>Usual amount (GH₵)</span><input name="amt" inputmode="decimal" value="${v.amt||''}" autocomplete="off"></label>
<label class="fld"><span>Due on day (1–31)</span><input name="due" inputmode="numeric" value="${v.due||1}" autocomplete="off"></label></div>
<label class="chk"><input type="checkbox" name="est" ${v.est?'checked':''}><span><b>Amount changes each month</b><br><small style="color:var(--mute)">For light, water and gas. You type the real amount when you pay.</small></span></label>
<div class="two"><label class="fld"><span>Category</span><select name="cat">${CATS.map(([k,l,,i])=>`<option value="${k}" ${v.cat===k?'selected':''}>${i} ${l}</option>`).join('')}</select></label>
<label class="fld"><span>Usually paid from</span><select name="acct">${ACCTS.map(a=>`<option ${v.acct===a?'selected':''}>${a}</option>`).join('')}</select></label></div>
<label class="fld"><span>Words in the alert (optional)</span><input name="match" value="${esc(v.match||'')}" placeholder="e.g. ecg, prepaid" autocomplete="off"></label>
<p class="sub">When a payment with one of these words is logged, this bill is ticked off as paid. Separate words with commas.</p>
<div class="err" id="er"></div><div class="btns"><button class="btn pri">${x?'Save':'Add bill'}</button>${x?'<button class="btn" type="button" id="rm">Delete</button>':''}<button class="btn" type="button" id="cx">Cancel</button></div></form>`);
$('cx').onclick=close;
if($('rm'))$('rm').onclick=()=>{change(()=>{st.bills=st.bills.filter(b=>b.id!==id)},'Bill deleted');close()};
$('fm').onsubmit=e=>{e.preventDefault();const f=$('fm').elements,name=f.name.value.trim(),amt=num(f.amt.value),due=Math.round(num(f.due.value));
if(!name){$('er').textContent='Give the bill a name.';return}if(amt<=0){$('er').textContent='Enter the usual amount.';return}if(!(due>=1&&due<=31)){$('er').textContent='The due day must be 1 to 31.';return}
const o={name,amt,due,est:f.est.checked,cat:CAT[f.cat.value]?f.cat.value:'other',acct:f.acct.value,match:f.match.value.trim()};
change(()=>{if(x)Object.assign(x,o);else st.bills.push({id:uid(),...o,paid:{},nm:[]})},x?'Saved':name+' added');close()}}
function billPay(id){const b=st.bills.find(x=>x.id===id);if(!b)return;const m=vm,r=billRows(st.bills,m,st.spend,today()).find(x=>x.b.id===id);
if(r.state==='paid'||r.state==='found'){const s=r.sid?st.spend.find(x=>x.id===r.sid):null;
open(`<h2 id="shT">${esc(b.name)}</h2><p class="sub">${mLabel(m)}: paid ${fmt(r.amt)} on ${dayLabel(r.paidOn||r.date)}${s?' · '+esc(s.note||'')+' · '+esc(s.acct||''):''}${r.state==='found'?'<br>Found in your spending automatically.':''}</p>
<div class="btns">${r.state==='found'?'<button class="btn" id="bNot">Not this bill</button>':'<button class="btn" id="bUn">Mark as not paid</button>'}<button class="btn pri" id="cx">OK</button></div>`);
$('cx').onclick=close;
if($('bNot'))$('bNot').onclick=()=>{change(()=>{b.nm=[...(b.nm||[]),r.sid].slice(-50)},'Unlinked from '+b.name);close()};
if($('bUn'))$('bUn').onclick=()=>{const pd=b.paid[m],sp=pd&&pd.sid?st.spend.find(x=>x.id===pd.sid):null;
change(()=>{delete b.paid[m];if(sp){st.spend=st.spend.filter(x=>x.id!==sp.id);unBal(sp,+sp.amt||0)}},sp?'Marked not paid · its '+fmt0(sp.amt)+' entry removed':'Marked not paid');close()};return}
const d=m===today().slice(0,7)?today():r.date;
open(`<h2 id="shT">Pay ${esc(b.name)}</h2><p class="sub">${mLabel(m)} · due ${dayLabel(r.date)}${b.est?' · the amount changes, so type what you paid':''}</p><form id="fm">
<div class="two"><label class="fld"><span>Amount paid (GH₵)</span><input name="amt" inputmode="decimal" value="${b.est?'':b.amt}" placeholder="${b.est?'Usually '+b.amt:''}" autocomplete="off"></label>
<label class="fld"><span>Paid from</span><select name="acct">${ACCTS.map(a=>`<option ${b.acct===a?'selected':''}>${a}</option>`).join('')}</select></label></div>
<label class="fld"><span>Date</span><input type="date" name="date" value="${d}"></label>
<div class="err" id="er"></div>
<div class="btns"><button class="btn pri">Mark paid &amp; log it</button><button class="btn" type="button" id="bAl">Already logged</button><button class="btn" type="button" id="cx">Cancel</button></div>
<p class="sub" style="margin-top:8px"><b>Already logged</b> marks it paid without adding the spending again, e.g. when it came in from a MoMo alert.</p></form>`);
$('cx').onclick=close;
const val=()=>{const f=$('fm').elements,a=num(f.amt.value);if(a<=0){$('er').textContent='Enter the amount you paid.';return null}return{a,acct:f.acct.value,date:okDate(f.date.value)?f.date.value:d}};
$('bAl').onclick=()=>{const v=val();if(!v)return;change(()=>{b.paid[m]={amt:v.a,date:v.date,sid:null};if(b.est)b.amt=v.a},b.name+' marked paid');close()};
$('fm').onsubmit=e=>{e.preventDefault();const v=val();if(!v)return;change(()=>{const sid=uid();st.spend.push({id:sid,amt:v.a,acct:v.acct,cat:b.cat,note:b.name,date:v.date,bill:b.id,...moveBal(v.acct,-v.a)});b.paid[m]={amt:v.a,date:v.date,sid};if(b.est)b.amt=v.a},fmt(v.a)+' paid · '+b.name);close()}}

/* ---------- Weekly review: where the money went, what to cut back ---------- */
function weekSheet(){const td=today(),wk=addDays(td,-((new Date(td+'T12:00').getDay()+6)%7)),pw=addDays(wk,-7),pe=addDays(wk,-1);
const inR=(a,b)=>st.spend.filter(x=>x.date>=a&&x.date<=b),cw=inR(wk,td),prev=inR(pw,pe);
const cs=catSpend(cw).filter(c=>c.v>0).sort((a,b)=>b.v-a.v),pv=Object.fromEntries(catSpend(prev).map(c=>[c.k,c.v]));
const tt=sum(cw),pt=sum(prev),up=cs.map(c=>({...c,d:c.v-(pv[c.k]||0)})).filter(c=>c.d>0).sort((a,b)=>b.d-a.d)[0];
const big=[...cw].sort((a,b)=>b.amt-a.amt).slice(0,3),S=billSummary(billRows(st.bills,td.slice(0,7),st.spend,td));
const tips=[up&&pt?`<li><b>${up.l}</b> is up ${fmt0(up.d)} on last week.</li>`:'',
big.length?`<li>Biggest payments: ${big.map(x=>esc(x.note||CAT[x.cat].l)+' '+fmt0(x.amt)).join(', ')}.</li>`:'',
S.subsMonth?`<li>Subscriptions cost you ${fmt0(S.subsMonth)} a month (${fmt0(S.subsYear)} a year). Cancel any you don’t use.</li>`:'',
S.left>0?`<li>Bills still to pay this month: ${fmt0(S.left)}. Keep that aside.</li>`:''].join('');
open(`<h2 id="shT">This week</h2><p class="sub">Since ${dayLabel(wk)}. Where your money went, and what you could cut back.</p>
<p class="num" style="font-size:34px;margin:10px 0 2px">${fmt0(tt)}</p><p class="sub">${pt?(tt>pt?`${fmt0(tt-pt)} more than all of last week (${fmt0(pt)})`:`${fmt0(pt-tt)} less than all of last week (${fmt0(pt)})`):'spent this week'}</p>
${cs.length?`<ul class="list" style="margin-top:12px">${cs.map(c=>`<li><div class="item"><span class="ic" style="--c:${c.c}">${CAT[c.k].i}</span><span class="n">${c.l}</span><span class="a">${fmt0(c.v)}</span><span class="m">${Math.round(c.v/tt*100)}% of the week${pv[c.k]?' · last week '+fmt0(pv[c.k]):''}</span></div></li>`).join('')}</ul>`:'<div class="list"><p class="empty">Nothing spent yet this week.</p></div>'}
<h3 class="gh">Where to cut back</h3><ul class="tips">${tips||'<li>Nothing stands out. Well done.</li>'}</ul>
<div class="btns"><button class="btn pri" id="cx">Done</button></div>`);$('cx').onclick=close}

/* ---------- Themes (remembered on each device) ---------- */
const THEMES=[['gold','jOsei Gold','#f7cf57','#ffffff'],['midnight','Midnight Glass','#1d2b63','#e0a923'],['violet','Royal Violet','#5b2be0','#c026d3'],['ocean','Ocean Blue','#0c3a6b','#2f8cff'],['kente','Kente Gold','#0f5132','#e0a923'],['daylight','Daylight','#eef1f8','#2f6fe0']];
const THEME_BAR={gold:'#f3c140',midnight:'#070a16',violet:'#0d0820',ocean:'#061a33',kente:'#0b120c',daylight:'#eef1f8'};
const curTheme=()=>document.documentElement.dataset.theme||'gold';
function setTheme(t){if(!THEME_BAR[t])t='gold';document.documentElement.dataset.theme=t;try{localStorage.setItem('josei-money-theme',t)}catch{}
const mt=document.querySelector('meta[name=theme-color]');if(mt)mt.content=THEME_BAR[t];render()}

/* ---------- Voice: speak to log money or ask a question ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition,TTS='speechSynthesis' in window;
const MIC='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
let rec=null;
function hush(){try{TTS&&speechSynthesis.cancel()}catch{}}
function speak(t){if(!TTS||!t)return;hush();const u=new SpeechSynthesisUtterance(t.replace(/GH₵\s?/g,'').replace(/^- /gm,'')+'');u.lang='en-GB';
const v=speechSynthesis.getVoices().find(v=>/^en-(GB|GH|NG|ZA)/.test(v.lang));if(v)u.voice=v;u.rate=1.02;speechSynthesis.speak(u)}
/** Listen once. onPart gets live words, onDone the final sentence. */
function listen(onPart,onDone,onFail){if(!SR){toast('Voice isn’t available in this browser. On iPhone use Safari.',1);return}
try{rec?.abort()}catch{}hush();rec=new SR();rec.lang='en-GB';rec.interimResults=true;rec.maxAlternatives=1;rec.continuous=false;
let final='',done=false;document.body.classList.add('listening');
rec.onresult=e=>{let t='';for(const r of e.results)t+=r[0].transcript;final=t.trim();onPart&&onPart(final)};
rec.onerror=e=>{done=true;document.body.classList.remove('listening');const m=e.error==='not-allowed'||e.error==='service-not-allowed'?'Allow the microphone: iPhone Settings → Apps → Safari → Microphone → Allow, then try again.':e.error==='no-speech'?'I didn’t hear anything. Tap the mic and speak.':'Voice stopped ('+e.error+'). Try again.';onFail?onFail(m):toast(m,1)};
rec.onend=()=>{document.body.classList.remove('listening');if(done)return;done=true;if(final)onDone(final);else{const m='I didn’t hear anything. Tap the mic and speak.';onFail?onFail(m):toast(m,1)}};
try{rec.start()}catch(e){document.body.classList.remove('listening');toast('Couldn’t start the microphone.',1)}}
const QWORDS=/^(what|what's|whats|how|am|is|are|was|were|which|where|when|why|who|can|could|should|would|do|does|did|tell|show|give|list|explain|help|summarise|summarize|compare)\b/i;
function voiceSheet(){
open(`<h2 id="shT">Listening…</h2><p class="sub">Say something like <b>“50 cedis fuel MoMo”</b>, <b>“received 2000 from WaterAid”</b>, or ask <b>“Am I overspending?”</b></p>
<div class="vwave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><div class="answer" id="heard" aria-live="polite">…</div><div class="err" id="er"></div>
<div class="btns"><button class="btn pri" id="vDone">Done</button><button class="btn" id="vAgain" hidden>Try again</button><button class="btn" id="cx">Cancel</button></div>`);
const H=$('heard');
const go=()=>listen(t=>{H.textContent=t},t=>{H.textContent=t;voiceRoute(t)},m=>{$('er').textContent=m;$('vAgain').hidden=false;$('shT').textContent='Voice'});
$('cx').onclick=()=>{try{rec?.abort()}catch{}close()};$('vDone').onclick=()=>{try{rec?.stop()}catch{}};$('vAgain').onclick=()=>{$('er').textContent='';$('vAgain').hidden=true;$('shT').textContent='Listening…';go()};go()}
function voiceRoute(t){
if(QWORDS.test(t)||/\?$/.test(t)){if(!store.signedIn){close();toast('Sign in (gear → Settings) to ask questions.',1);return}askSheet(t,{speak:true});return}
if(/\b(received|receive|got paid|paid me|income|deposit|came in|collected)\b/i.test(t)){logSheet(null,'recv');const q=parseQuick(t),f=$('fm')?.elements;if(f){if(q.amt&&f.amt)f.amt.value=q.amt;if(q.acct&&f.acct)f.acct.value=q.acct;if(f.note)f.note.value=(q.note||t).slice(0,120);if(q.date&&f.date)f.date.value=q.date}toast('Check it, then tap Save',1);return}
logSheet(null,'spent');const sm=$('smart');if(sm){sm.value=t.slice(0,200);sm.dispatchEvent(new Event('input'))}toast('Check it, then tap Save',1)}

/* ---------- Security: Face ID lock (a passkey on this device) and hidden amounts ----------
This locks this device's screen. Your data in the cloud is protected separately by your password. */
const LOCK_KEY='josei-money-lock';
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))),unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const lockOn=()=>{try{return !!localStorage.getItem(LOCK_KEY)}catch{return false}};
function lockOff(){try{localStorage.removeItem(LOCK_KEY);localStorage.removeItem(LOCK_KEY+'-tr')}catch{}}
let pwOK=false; // unlocked with the password this session: Face ID can be reset or turned off
async function bioAvailable(){try{return !!(window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())}catch{return false}}
// Checked ahead of time: Safari only allows Face ID straight after a tap, with no waiting in between.
let bioOK=null;bioAvailable().then(v=>{bioOK=v});
const bioErr=e=>{const n=e&&e.name||'',m=e&&e.message||String(e||'');
if(n==='NotAllowedError')return 'Face ID didn’t start or was cancelled. If you saw a “Scan QR Code” screen, this phone has lost its Face ID key: tap “Use my password instead”, then Settings → Security → Set up Face ID again.';
if(n==='InvalidStateError')return 'This device already has a JOsei Money lock. Turn it off and on again. ('+m+')';
if(n==='SecurityError')return 'Face ID can only be used from the real app address (joseimediahub.github.io). ('+m+')';
if(n==='NotSupportedError')return 'This browser can’t use Face ID here. On iPhone open the app from the home-screen icon or Safari. ('+m+')';
return 'Face ID didn’t work: '+(n?n+': ':'')+m};
let bioLast='';
async function lockSetup(){const c=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{name:'JOsei Money'},
user:{id:crypto.getRandomValues(new Uint8Array(16)),name:store.email||'JOsei Money',displayName:'JOsei Money lock'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'preferred'},hints:['client-device'],timeout:60000}});
localStorage.setItem(LOCK_KEY,b64(c.rawId));
let tr=['internal'];try{const t=c.response.getTransports&&c.response.getTransports();if(t&&t.length)tr=t.filter(x=>x!=='hybrid').concat(t.includes('internal')?[]:['internal'])}catch{}
try{localStorage.setItem(LOCK_KEY+'-tr',JSON.stringify(tr))}catch{}}
const lockTr=()=>{try{const t=JSON.parse(localStorage.getItem(LOCK_KEY+'-tr')||'null');if(Array.isArray(t)&&t.length)return t}catch{}return ['internal']};
/** Ask for Face ID. Resolves true when the person is verified (or no lock is set). */
async function bio(){if(!lockOn())return true;try{const a=await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),
allowCredentials:[{type:'public-key',id:unb64(localStorage.getItem(LOCK_KEY)),transports:lockTr()}],userVerification:'required',hints:['client-device'],timeout:60000}});
const f=new Uint8Array(a.response.authenticatorData)[32];bioLast=f&4?'':'Face ID wasn’t confirmed.';return !!(f&4)}catch(e){bioLast=bioErr(e);return false}}
let lastAway=0;
function showLock(){if(!lockOn())return;hideAmts=true;setEye();render();close();$('lock').hidden=false;$('lockErr').textContent='';$('lockPwF').hidden=true;$('lockEm').textContent=store.email||'your account';$('lockPw').hidden=!store.signedIn}
async function tryUnlock(){$('lockErr').textContent='';if(await bio())$('lock').hidden=true;else $('lockErr').textContent=(bioLast||'Not unlocked.')+' Try again, or use your password.'}
function setEye(){const b=$('eyeBtn');if(!b)return;b.setAttribute('aria-pressed',String(!hideAmts));b.setAttribute('aria-label',hideAmts?'Show amounts':'Hide amounts');b.classList.toggle('on',!hideAmts);try{localStorage.setItem('josei-money-hide',hideAmts?'1':'0')}catch{}}
async function toggleEye(){if(hideAmts&&!(await bio())){toast(bioLast||'Face ID needed to show amounts',1);return}hideAmts=!hideAmts;setEye();render()}
/* Sensitive buttons ask for Face ID first (when the lock is on). */
const GUARD='#rm,#rgo,#bk,#csv2,#signOut,#pf button,#mkKey,#clrKeys,#unconf';
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest(GUARD);if(!b||!lockOn()||b.dataset.ok)return;
e.preventDefault();e.stopImmediatePropagation();bio().then(ok=>{if(!ok){toast(bioLast||'Face ID needed for that',1);return}b.dataset.ok='1';b.click();delete b.dataset.ok})},true);
document.addEventListener('submit',e=>{if(e.target.id==='pf'&&lockOn()&&!e.target.dataset.ok){e.preventDefault();e.stopImmediatePropagation();
bio().then(ok=>{if(!ok){toast('Face ID needed for that',1);return}e.target.dataset.ok='1';e.target.requestSubmit();delete e.target.dataset.ok})}},true);

async function suggestBudgets(){
toast('Working out budgets from your spending…',1);
try{const r=await store.ask({mode:'json',prompt:`From George's spending data (Ghana cedis), suggest a realistic monthly budget for each of these category keys: ${CATS.map(c=>c[0]+' ('+c[1]+')').join(', ')}. Base it on his recent spending, keep a little room, and keep the total within his income if possible. If there's little data, give sensible amounts for a small photo/video business owner in Bolgatanga. Reply with JSON only: an object of category key to whole-number amount.\n\nDATA: ${JSON.stringify(snapshot())}`});const v=r&&r.json;
const pre={};CATS.forEach(([k])=>{const n=+(v&&v[k]);if(isFinite(n)&&n>=0)pre[k]=Math.round(n)});budgetSheet(pre)}catch(e){toast(askError(e),1)}}

function csv(){
const c=v=>{const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const L=['Section,Name,Qty,Unit price / Total,Paid,Amount (GH₵),Status / date,Notes'];
ORDER.forEach(k=>st[k].forEach(x=>{
if(k==='toPay')L.push([SEC[k].t,x.name,'',x.total,x.paid,SEC[k].v(x),'',x.note].map(c).join(','));
else if(k==='equip'||k==='hold')L.push([SEC[k].t,x.name,x.qty,x.price,'',qv(x),'',x.note].map(c).join(','));
else if(k==='pending')L.push([SEC[k].t,x.client,'','','','',x.done?'Delivered':'Pending',x.item+(x.note?' – '+x.note:'')].map(c).join(','));
else L.push([SEC[k].t,x.name,'','','',SEC[k].v(x),k==='cashIn'?(x.got?'Received':'Expected'):'',x.note].map(c).join(','))}));
[...st.inc.map(x=>['Money in',x.note||INCL[x.src],'','','',x.amt,x.date+' · '+x.acct,INCL[x.src]]),...st.spend.map(x=>['Money out',x.note||CAT[x.cat].l,'','','',-x.amt,x.date+' · '+x.acct,CAT[x.cat].l+(x.over?' · over limit: '+(x.reason||''):'')])].sort((a,b)=>a[6].localeCompare(b[6])).forEach(r=>L.push(r.map(c).join(',')));
const T=totals();L.push('','Gross cash in,,,,,'+T.gin,'Total outflow,,,,,'+T.out,'Net balance,,,,,'+T.net);return L.join('\n')}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
const C=s=>e.target.closest(s);let t;
if(C('#ov')&&!C('.sheet')){askCtl?.abort();close();return}
if(t=C('[data-tab]')){go(t.dataset.tab);return}
if(t=C('[data-sec]')){go(t.dataset.sec);return}
if(t=C('[data-fil]')){fil=t.dataset.fil;render();return}
if(t=C('[data-per]')){per=t.dataset.per;if(per==='month')vm=vd.slice(0,7);render();return}
if(t=C('[data-day]')){vd=t.dataset.day;vm=vd.slice(0,7);per='day';if(view!=='money')go('money');else{render();scrollTo({top:0})}return}
if(t=C('[data-spend]')){if(!readOnly)logSheet(t.dataset.spend,'spent');return}
if(t=C('[data-inc]')){if(!readOnly)logSheet(t.dataset.inc,'recv');return}
if(t=C('[data-bcat]')){if(!readOnly)budgetSheet();return}
if(t=C('[data-bpay]')){if(!readOnly)billPay(t.dataset.bpay);return}
if(t=C('[data-bill]')){if(!readOnly)billSheet(t.dataset.bill);return}
if(t=C('[data-preset]')){if(!readOnly)billSheet(null,+t.dataset.preset);return}
if(C('#addBill')){billSheet(null);return}
if(C('[data-week]')){weekSheet();return}
if(t=C('[data-acct]')){if(readOnly)return;const a=t.dataset.acct;oneField(a+' balance','Current balance (GH₵)',st.accts[a]?st.accts[a].bal:'',v=>{const n=num(v);change(()=>st.accts[a]={bal:n,at:today(),v:uid()},a+' balance set')},'Check your '+a+(a==='Cash'?' at hand':' app')+' and enter the balance. Logged money and pasted alerts keep it up to date after that.');return}
if(t=C('[data-edit]')){openEd(lsec,t.dataset.edit);return}
if(t=C('[data-tick]')){const f=lsec==='cashIn'?'got':'done';const x=st[lsec].find(i=>i.id===t.dataset.tick);if(x)change(()=>x[f]=!x[f]);return}
if(C('#pPrev')||C('#pNext')){const d=C('#pPrev')?-1:1;if(per==='day'){vd=addDays(vd,d);vm=vd.slice(0,7)}else vm=shiftM(vm,d);render();return}
if(C('#mPrev')){vm=shiftM(vm,-1);render();return}if(C('#mNext')){vm=shiftM(vm,1);render();return}
if(C('#editBud')){budgetSheet();return}if(C('#editLim')){limitsSheet();return}if(C('#askBud')){suggestBudgets();return}
if(C('#addRow')){openEd(lsec,null);return}
if(C('#bell')||C('#bell2')){alertsSheet();return}
if(C('#askBtn')){askSheet();return}
if(C('#goalBtn')||C('#goalBtn2')){if(readOnly)return;oneField('Your goal','Net balance goal (GH₵)',st.goal,v=>{const n=num(v);if(n<=0){$('er').textContent='Enter an amount.';return false}change(()=>st.goal=n,'Goal set to '+fmt0(n))});return}
if(C('#month')){oneField('Rename ledger month','Month label',st.month,v=>change(()=>st.month=v,'Renamed'));return}
if(C('#csv')){const s=csv();const fb=()=>{open(`<h2 id="shT">Copy as CSV</h2><p class="sub">Select all and copy, then paste into Excel or Google Sheets.</p><textarea rows="10" readonly style="margin-top:12px;font-size:13px">${esc(s)}</textarea><div class="btns"><button class="btn" id="cx">Close</button></div>`);$('cx').onclick=close};try{navigator.clipboard.writeText(s).then(()=>toast('Copied, paste into Excel or Sheets',1),fb)}catch(_){fb()}return}
});
document.addEventListener('toggle',e=>{if(e.target.matches?.('details.fin')&&!q.trim())doneOpen=e.target.open},true);
document.addEventListener('input',e=>{if(e.target.id==='q'){q=e.target.value;$('lb').innerHTML=listBody(lsec)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('ov').classList.contains('on')){askCtl?.abort();close()}});
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if((['home','money','budget','bills'].includes(h)||SEC[h])&&h!==view)go(h)});
$('plus').onclick=()=>{if(SEC[view]&&!['cashIn','toPay'].includes(view))openEd(view,null);else logSheet(null,view==='cashIn'?'recv':'spent')};
document.addEventListener('paste',e=>{if($('ov').classList.contains('on')||readOnly)return;const t=(e.clipboardData||{}).getData?.('text')||'';if(/(gh[s₵c]|₵)\s?\d/i.test(t)&&/(balance|transaction|alert|payment|received|debit|credit)/i.test(t)){e.preventDefault();logSheet(null,'alert',t)}});


/* ---------- settings: sync account, iPhone Shortcut, backup ---------- */
function askError(e){
if(e&&e.message==='signin')return 'Sign in to sync (Settings) to use Ask.';
const m=String(e&&(e.context?.status||e.message)||'');
if(/credit balance/i.test(String(e&&e.message)))return 'Your Claude account has no credit. Add some at console.anthropic.com → Billing, then ask again.';
if(/401|invalid x-api-key|authentication/i.test(String(e&&e.message)))return 'The Claude API key on Supabase isn’t valid. Make a new key and save it again.';
if(/500|ANTHROPIC_API_KEY/i.test(m))return 'Ask needs your Claude API key on Supabase (README step 5).';
if(/404|not found/i.test(m))return 'The Ask function isn’t set up on Supabase yet. See README step 5.';
if(/FunctionsFetchError|Failed to send|Failed to fetch|Load failed/i.test(String(e&&e.name)+' '+m)&&navigator.onLine)return 'Couldn’t reach Ask. If it was just set up, wait a minute; otherwise it isn’t switched on yet (README step 5).';
if(/429|rate/i.test(m))return 'Too many questions just now. Try again in a minute.';
return navigator.onLine?'Couldn’t get an answer right now.':'You’re offline. Ask needs the internet.'}
function settingsSheet(){
const conf=getConfig();
const acct=!store.configured?`<p class="sub">Sync keeps your iPhone, iPad and PC showing the same figures. It uses a free Supabase account (README step 2). Paste the two values from Supabase → Project Settings → API.</p>
<form id="cf"><label class="fld"><span>Project URL</span><input name="url" placeholder="https://xxxx.supabase.co" value="${esc(conf?.url||'')}" autocomplete="off" autocapitalize="off"></label>
<label class="fld"><span>Anon public key</span><input name="key" placeholder="eyJhbGci…" value="${esc(conf?.anonKey||'')}" autocomplete="off" autocapitalize="off"></label>
<div class="btns"><button class="btn pri">Connect</button></div></form>`
:!store.signedIn?`<p class="sub">Sign in with your email and password. Use the same ones on every device. First time? Type them and tap <b>Create account</b>.</p>
<form id="sf"><label class="fld"><span>Email</span><input name="email" type="email" autocomplete="username" autocapitalize="off" placeholder="you@example.com"></label>
<label class="fld"><span>Password</span><input name="pw" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" minlength="8"></label>
<label class="fld" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="pwShow" style="width:auto"><span>Show password</span></label>
<div class="btns"><button class="btn pri" id="sfBtn">Sign in</button><button class="btn" type="button" id="suBtn">Create account</button><button class="btn" type="button" id="fpBtn">Forgot password</button>${builtIn?'':'<button class="btn" type="button" id="unconf">Change Supabase project</button>'}</div></form>`
:`<p class="sub">Signed in as <b>${esc(store.email)}</b>. Your money syncs across your devices by itself.<br>${esc(store.error||(store.dirty?'Some changes are waiting to be sent.':'Last synced '+(store.lastSync?ago(store.lastSync):'not yet')+'.'))}</p><div class="btns"><button class="btn" id="syncNow">Sync now</button><button class="btn" id="signOut">Sign out</button></div>
<form id="pf"><label class="fld"><span>${pwPrompt?'Choose your password (8+ characters), then use it on every device':'New password'}</span><input name="pw" type="password" autocomplete="new-password" minlength="8"></label>
<div class="btns"><button class="btn ${pwPrompt?'pri':''}">${pwPrompt?'Save password':'Change password'}</button></div></form>`;
open(`<h2 id="shT">Settings</h2>
<h3 class="gh">Appearance</h3><div class="themes" role="radiogroup" aria-label="Theme">${THEMES.map(([k,l,a,b])=>`<button type="button" role="radio" aria-checked="${curTheme()===k}" data-theme-pick="${k}"><i style="background:linear-gradient(135deg,${a},${b})"></i><span>${l}</span></button>`).join('')}</div>
<h3 class="gh">Sync across iPhone, iPad and PC</h3>${acct}<div class="err" id="er"></div>
<h3 class="gh">Security</h3><p class="sub">${lockOn()?'Face ID lock is <b>on</b>. The app asks for Face ID when it opens, and before showing amounts, deleting, restoring or copying backups, changing your password or signing out.':'Lock the app with Face ID (or Touch ID / Windows Hello on a PC). It asks when the app opens and before sensitive actions.'}</p>
<div class="btns"><button class="btn ${lockOn()?'':'pri'}" type="button" id="lockTgl">${lockOn()?'Turn off Face ID lock':'Turn on Face ID lock'}</button>${lockOn()?'<button class="btn" type="button" id="lockRedo">Set up Face ID again</button>':''}</div>
<h3 class="gh">Auto-log MoMo &amp; Access Bank alerts (iPhone)</h3>
${store.signedIn?`<p class="sub">An iPhone Shortcuts automation sends each alert SMS here in the background. On <b>each phone</b> that gets the alerts: make a key on that phone, then follow the <a href="https://github.com/joseimediahub/josei-money/blob/main/docs/iphone-shortcuts.md" target="_blank" rel="noopener">iPhone steps</a>. The same alert from two phones is only counted once.</p><div class="btns"><button class="btn" id="mkKey">Make Shortcut key for this phone</button><button class="btn" type="button" id="clrKeys">Stop all keys</button></div><div id="keyOut"></div>`:'<p class="sub">Set up sync first. Until then, copy an alert and use + → Paste alert.</p>'}
<h3 class="gh">Backup</h3><p class="sub">Copy everything as a backup, or restore from one.</p>
<div class="btns"><button class="btn" id="bk">Copy backup</button><button class="btn" id="rs">Restore from backup</button><button class="btn" id="csv2">Copy as CSV</button></div>
<div class="btns"><button class="btn" id="cx">Close</button></div>`);
$('cx').onclick=close;
$('sheet').querySelectorAll('[data-theme-pick]').forEach(b=>b.onclick=()=>{setTheme(b.dataset.themePick);$('sheet').querySelectorAll('[data-theme-pick]').forEach(x=>x.setAttribute('aria-checked',String(x===b)))});
$('lockTgl').onclick=async()=>{$('er').textContent='';try{if(lockOn()){if(!pwOK&&!(await bio())){$('er').textContent=bioLast+' You can also lock the app, tap “Use my password instead”, then turn it off.';return}lockOff();toast('Face ID lock is off',1)}else{
if(!store.signedIn){$('er').textContent='Sign in first, so you can always get back in with your password if Face ID fails.';return}
if(bioOK===false){$('er').textContent='This device has no Face ID / fingerprint unlock that the app can use. On iPhone check Settings → Face ID & Passcode, and that a passcode is set.';return}
await lockSetup();toast('Face ID lock is on',1)}settingsSheet()}catch(e){$('er').textContent=bioErr(e)}};
if($('lockRedo'))$('lockRedo').onclick=async()=>{$('er').textContent='';try{await lockSetup();toast('Face ID set up again on this device',1);settingsSheet()}catch(e){$('er').textContent=bioErr(e)}};
if($('cf'))$('cf').onsubmit=async e=>{e.preventDefault();const f=$('cf').elements;if(!/^https:\/\/.+/.test(f.url.value.trim())||f.key.value.trim().length<20){$('er').textContent='Check the URL and key.';return}
setConfig({url:f.url.value,anonKey:f.key.value});store.open();await store.connect();settingsSheet()};
if($('unconf'))$('unconf').onclick=async()=>{setConfig(null);store.open();await store.connect();settingsSheet()};
if($('sf')){const authMsg=err=>{const m=String(err&&err.message||'');
if(/invalid login/i.test(m))return 'Wrong email or password. First time on this account? Tap Create account.';
if(/not confirmed/i.test(m))return 'Confirm your email first: open the email from Supabase and tap its link, then sign in here.';
if(/already registered|already exists/i.test(m))return 'That email already has an account. Tap Sign in instead.';
if(/signups? not allowed|disabled/i.test(m))return 'New accounts are switched off for this app. Use Sign in.';
if(/password/i.test(m))return 'Use a password of at least 8 characters.';
return navigator.onLine?(m||'Could not sign in.'):'You’re offline. Connect to the internet to sign in.'};
const go=async up=>{const f=$('sf').elements,em=f.email.value.trim(),pw=f.pw.value;$('er').textContent='';
if(!/\S+@\S+\.\S+/.test(em)){$('er').textContent='Enter your email.';return}
if(pw.length<8){$('er').textContent='Use a password of at least 8 characters.';return}
try{if(up&&!(await store.signUp(em,pw))){$('er').textContent='Account made. Open the email from Supabase and tap its link once, then come back here and tap Sign in.';return}
if(!up)await store.signIn(em,pw);await afterSignIn();settingsSheet()}catch(err){$('er').textContent=authMsg(err)}};
$('pwShow').onchange=e=>{$('sf').elements.pw.type=e.target.checked?'text':'password'};$('sf').onsubmit=e=>{e.preventDefault();go(false)};$('suBtn').onclick=()=>go(true);
$('fpBtn').onclick=async()=>{const em=$('sf').elements.email.value.trim();$('er').textContent='';if(!/\S+@\S+\.\S+/.test(em)){$('er').textContent='Type your email first, then tap Forgot password.';return}
try{await store.resetPassword(em);$('er').textContent='Email sent. Open it and tap the link: the app opens signed in and asks you to choose a password.'}catch(err){$('er').textContent=/rate|too many|429/i.test(String(err&&err.message))?'Too many emails just now. Wait an hour and try again.':authMsg(err)}}}
if($('pf'))$('pf').onsubmit=async e=>{e.preventDefault();const pw=$('pf').elements.pw.value;$('er').textContent='';
if(pw.length<8){$('er').textContent='Use a password of at least 8 characters.';return}
try{await store.setPassword(pw);pwPrompt=false;settingsSheet();toast('Password saved. Use it to sign in on your other devices.',1)}catch(err){$('er').textContent=/different|same/i.test(String(err&&err.message))?'That is already your password.':(err.message||'Could not save the password.')}};
if($('signOut'))$('signOut').onclick=async()=>{await store.signOut();setStatus();settingsSheet();render()};
if($('syncNow'))$('syncNow').onclick=async()=>{const ok=await syncNow();settingsSheet();toast(ok?'Synced':store.error||'Not synced',1)};
if($('clrKeys'))$('clrKeys').onclick=async()=>{if(!confirm('Stop every Shortcut key? Alerts stop arriving until you make new keys.'))return;try{await store.clearShortcutKeys();$('keyOut').innerHTML='';toast('All Shortcut keys stopped',1)}catch(err){$('er').textContent='Couldn’t stop the keys: '+(err.message||err)}};
if($('mkKey'))$('mkKey').onclick=async()=>{try{const k=await store.newShortcutKey();$('keyOut').innerHTML=`<div class="calc" style="word-break:break-all"><b>Web address</b><br><span id="ku"></span><br><br><b>Key</b> (shown once; your other phones’ keys keep working)<br><span id="kk"></span></div><div class="btns"><button class="btn" id="cpK">Copy key</button><button class="btn" id="cpU">Copy web address</button></div>`;
$('ku').textContent=store.inboxUrl();$('kk').textContent=k;$('cpK').onclick=()=>copy(k);$('cpU').onclick=()=>copy(store.inboxUrl())}catch(err){$('er').textContent='Couldn’t make a key. Did you run supabase/schema.sql? ('+(err.message||err)+')'}};
$('bk').onclick=()=>copy(JSON.stringify(st),'Backup copied. Paste it into Notes or an email to yourself.');
$('csv2').onclick=()=>copy(csv(),'Copied, paste into Excel or Sheets');
$('rs').onclick=()=>{open(`<h2 id="shT">Restore from backup</h2><p class="sub">Paste a backup you copied earlier. This replaces what’s in the app now (you can Undo).</p><textarea id="rt" rows="8" style="margin-top:12px"></textarea><div class="err" id="er"></div><div class="btns"><button class="btn pri" id="rgo">Restore</button><button class="btn" id="cx">Cancel</button></div>`);
$('cx').onclick=close;$('rgo').onclick=()=>{let d;try{d=JSON.parse($('rt').value)}catch{$('er').textContent='That isn’t a valid backup.';return}if(!d||!Array.isArray(d.cashIn)){$('er').textContent='That isn’t a JoSei Money backup.';return}change(()=>{st=norm(d)},'Backup restored');close()}};
}
function copy(text,msg){const fb=()=>{open(`<h2 id="shT">Copy</h2><p class="sub">Select all and copy.</p><textarea rows="8" readonly style="margin-top:12px;font-size:13px">${esc(text)}</textarea><div class="btns"><button class="btn" id="cx">Close</button></div>`);$('cx').onclick=close};
try{navigator.clipboard.writeText(text).then(()=>toast(msg||'Copied',1),fb)}catch(_){fb()}}

/* ---------- sync & phone inbox ---------- */
function setStatus(t,kind){const c={ok:'#1fa055',local:'#e58a00',busy:'#e58a00',warn:'#e23b4e',error:'#e23b4e'}[kind]||'#8a93b8';
sync(t||(!store.configured?'On this device':!store.signedIn?'Not signed in':store.error?'Not synced':!store.checked?'Checking…':store.dirty?'Saving…':'Synced'),kind?c:!store.signedIn?c:store.error?'#e23b4e':store.checked&&!store.dirty?'#1fa055':'#e58a00')}
async function syncNow(){if(!store.signedIn)return false;const ok=await store.sync();checkInbox();return ok}
function refreshInboxBadge(n){const b=$('inboxBtn');b.hidden=!n;b.textContent=n+' new alert'+(n===1?'':'s')}
let inboxRows=[];
async function checkInbox(){if(!store.signedIn)return;inboxRows=await store.inbox();refreshInboxBadge(inboxRows.length)}
function openInbox(){if(!inboxRows.length)return;inboxIds=inboxRows.map(r=>r.id);logSheet(null,'alert',inboxRows.map(r=>r.text).join('\n\n'))}
async function afterSignIn(){$('askBtn').hidden=!store.signedIn;setStatus('Syncing…','busy');await syncNow();render()}

/* ---------- Siri / Shortcut links: ?log=50 fuel momo  ?sms=<alert text>  ?add=spent|recv|alert ---------- */
function handleLinks(){let p;try{p=new URLSearchParams(location.search)}catch{return}
const log=p.get('log'),sms=p.get('sms'),add=p.get('add');if(!log&&!sms&&!add)return;
try{history.replaceState(null,'',location.pathname+location.hash)}catch{}
if(sms)logSheet(null,'alert',sms.slice(0,3000));
else if(log){logSheet(null,'spent');const sm=$('smart');if(sm){sm.value=log.slice(0,200);sm.dispatchEvent(new Event('input'))}}
else if(['spent','recv','alert'].includes(add))logSheet(null,add)}

/* ---------- start ---------- */
const store=new Store({onStatus:setStatus,onState:adopt,onAuth:on=>{if(on)afterSignIn();else{$('askBtn').hidden=true;setStatus();render()}}});
// Arrived from a Supabase email link (password reset / confirm)? Supabase reads the tokens from the address.
const fromLink=(/[#&?]type=(recovery|signup|magiclink|invite|email)/.exec(location.hash+location.search)||[])[1]||'';
let pwPrompt=false;
try{const h=location.hash.slice(1);if(['home','money','budget','bills'].includes(h))view=h;else if(SEC[h]){view=h;lsec=h}}catch(e){}
{const local=store.loadLocal();st=norm(local);const k=Object.keys(seedFiles)[0];
if(!local&&k)seedFiles[k]().then(d=>{if(isBlank(store.loadLocal())){st=norm(d);persist();render()}}).catch(()=>{})}
store.open();$('askBtn').hidden=!store.signedIn;setStatus();render();handleLinks();
$('micBtn').hidden=!SR;setEye();
$('eyeBtn').onclick=toggleEye;$('unlockBtn').onclick=tryUnlock;
$('lockPw').onclick=()=>{$('lockPwF').hidden=false;$('lockPwF').elements.pw.focus()};
$('lockPwF').onsubmit=async e=>{e.preventDefault();$('lockErr').textContent='';try{await store.signIn(store.email,$('lockPwF').elements.pw.value);$('lockPwF').elements.pw.value='';pwOK=true;$('lock').hidden=true;toast('Unlocked. If Face ID keeps failing: Settings → Security → Set up Face ID again.',1)}catch{$('lockErr').textContent='Wrong password.'}};
if(lockOn())showLock();
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')lastAway=Date.now();else if(lockOn()&&lastAway&&Date.now()-lastAway>60000)showLock()});
document.addEventListener('click',e=>{const qa=e.target.closest('[data-qa]');if(qa){const k=qa.dataset.qa;
if(k==='topay')go('toPay');else if(k==='bills')go('bills');else if(k==='week')weekSheet();else if(k==='voice')voiceSheet();else if(k==='ask'){if(store.signedIn)askSheet();else toast('Sign in (gear → Settings) to use Ask.',1)}else logSheet(null,k);return}
if(e.target.closest('#sync,#upd')){if(store.signedIn){setStatus('Syncing…','busy');syncNow().then(ok=>toast(ok?'Up to date':store.error,1))}else settingsSheet();return}
if(e.target.closest('#micBtn'))voiceSheet();else if(e.target.closest('#gear'))settingsSheet();else if(e.target.closest('#inboxBtn'))openInbox()});
(async()=>{const on=await store.connect();$('askBtn').hidden=!on;if(!$('lock').hidden){$('lockPw').hidden=!on;$('lockEm').textContent=store.email}setStatus();if(on){await syncNow();render();if(fromLink){pwPrompt=fromLink==='recovery';settingsSheet()}}})();
// Stay in step: send changes when leaving the app, fetch when coming back, and check every 20 seconds while it is open.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){syncNow();if(!ed)render()}else if(store.dirty)store.sync()});
addEventListener('pagehide',()=>{if(store.dirty)store.sync()});
addEventListener('online',()=>syncNow());addEventListener('offline',()=>setStatus('Offline','warn'));
setInterval(()=>{if(document.visibilityState==='visible'&&store.signedIn&&!store.error&&navigator.onLine)syncNow()},20000);
// The app open twice in one browser (a tab and the installed app): show the same money in both.
addEventListener('storage',e=>{if(e.key===DATA_KEY&&e.newValue)adopt(store.loadLocal())});
if('serviceWorker' in navigator&&import.meta.env.PROD)addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
