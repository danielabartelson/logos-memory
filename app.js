'use strict';
// Logos Memory v0.1. All progress is stored on this device only. No user text is ever rendered as HTML.
const KEY='logos-memory-v1',GOAL=300,TOTAL='31,102';
const BOOKS='Genesis:50,Exodus:40,Leviticus:27,Numbers:36,Deuteronomy:34,Joshua:24,Judges:21,Ruth:4,1 Samuel:31,2 Samuel:24,1 Kings:22,2 Kings:25,1 Chronicles:29,2 Chronicles:36,Ezra:10,Nehemiah:13,Esther:10,Job:42,Psalms:150,Proverbs:31,Ecclesiastes:12,Song of Solomon:8,Isaiah:66,Jeremiah:52,Lamentations:5,Ezekiel:48,Daniel:12,Hosea:14,Joel:3,Amos:9,Obadiah:1,Jonah:4,Micah:7,Nahum:3,Habakkuk:3,Zephaniah:3,Haggai:2,Zechariah:14,Malachi:4,Matthew:28,Mark:16,Luke:24,John:21,Acts:28,Romans:16,1 Corinthians:16,2 Corinthians:13,Galatians:6,Ephesians:6,Philippians:4,Colossians:4,1 Thessalonians:5,2 Thessalonians:3,1 Timothy:6,2 Timothy:4,Titus:3,Philemon:1,Hebrews:13,James:5,1 Peter:5,2 Peter:3,1 John:5,2 John:1,3 John:1,Jude:1,Revelation:22'.split(',').map(s=>{const[n,c]=s.split(':');return{n,c:+c}});
const TR={web:'World English Bible',bsb:'Berean Standard Bible'};
const $=s=>document.querySelector(s);
const el=(t,a={},...k)=>{const n=document.createElement(t);for(const[x,v]of Object.entries(a))x==='class'?n.className=v:n.setAttribute(x,v);for(const c of k.flat())n.append(c);return n};
const sv=(t,a={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',t);for(const[x,v]of Object.entries(a))n.setAttribute(x,v);return n};
const pad=n=>String(n).padStart(2,'0'),today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const diff=(a,b)=>Math.round((new Date(a+'T00:00')-new Date(b+'T00:00'))/864e5);
const parse=r=>{const m=/^(.+) (\d+):(\d+)(?:-(\d+))?$/.exec(r);return m&&{b:m[1],c:+m[2],v1:+m[3],v2:+(m[4]||m[3])}};
const def=()=>({tr:'web',list:'christian-identity',cur:null,done:{},secs:{},rd:{}});
function clean(r){const o=def();if(!r||typeof r!=='object')return o;
 if(r.tr in TR)o.tr=r.tr;if(typeof r.list==='string')o.list=r.list.slice(0,40);
 for(const k of['done','secs','rd'])if(r[k]&&typeof r[k]==='object')for(const[a,b]of Object.entries(r[k]).slice(0,6000))if(k==='done'?b===1:Number.isFinite(b)&&b>=0)o[k][a.slice(0,40)]=b;
 const c=r.cur;if(c&&typeof c.ref==='string'&&typeof c.start==='string')o.cur={ref:c.ref.slice(0,40),start:c.start.slice(0,10),len:Math.min(9,Math.max(3,+c.len||3)),rev:String(c.rev||'').slice(0,10)};
 return o}
let S=def(),LISTS=[],TX={},view='mem';
try{S=clean(JSON.parse(localStorage.getItem(KEY)))}catch{}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch{}};
const jget=async u=>{const r=await fetch(u);if(!r.ok)throw 0;return r.json()};
const loadTx=async()=>{if(TX[S.tr]===undefined)try{TX[S.tr]=await jget('data/'+S.tr+'.json')}catch{TX[S.tr]=null}};
const verse=(b,c,v)=>TX[S.tr]?.[b]?.[c]?.[v];
function mem(){const v=new Set(),ch={};for(const r in S.done){const p=parse(r);if(!p)continue;for(let i=p.v1;i<=p.v2;i++)v.add(p.b+' '+p.c+':'+i);(ch[p.b]??=new Set()).add(p.c)}return{v:v.size,ch}}
function streak(){let n=0,d=new Date();if((S.secs[today()]||0)<GOAL)d.setDate(d.getDate()-1);for(;;){const k=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());if((S.secs[k]||0)<GOAL)return n;n++;d.setDate(d.getDate()-1)}}
function chart(m){const s=sv('svg',{viewBox:'0 0 340 340',width:'100%',role:'img','aria-label':'Progress circle, 66 books clockwise from Genesis'});
 BOOKS.forEach((b,i)=>{const a=i/66*2*Math.PI-Math.PI/2,L=10+8*Math.sqrt(b.c),f=(m.ch[b.n]?.size||0)/b.c,p=(r,c)=>sv('line',{x1:170+48*Math.cos(a),y1:170+48*Math.sin(a),x2:170+(48+r)*Math.cos(a),y2:170+(48+r)*Math.sin(a),stroke:c,'stroke-width':3});
  s.append(p(L,'#A3A98F'));if(f>0)s.append(p(Math.max(4,L*f),'#DF704E'))});return s}
function go(v){view=v;render()}
async function render(){await loadTx();const a=$('#app');a.replaceChildren(({mem:memView,read:readView,cal:calView,stats:statsView,set:setView})[view]());
 if(view!=='read'){const tabs=[['mem','Memorize'],['cal','Calendar'],['stats','Stats']];a.append(el('button',{class:'menu','aria-label':'Settings menu',onclick:'0'},'⋮⋮⋮'),el('nav',{},tabs.map(([k,n])=>{const b=el('button',{class:view===k?'on':''},n);b.onclick=()=>go(k);return b})));a.querySelector('.menu').onclick=()=>go('set')}}
function memView(){const m=mem(),n=String(Math.min(m.v,99999)).padStart(5,'0'),c=S.cur,t=today(),p=c&&parse(c.ref),L=LISTS.find(l=>l.id===S.list),box=el('div',{class:'card'});
 const w=el('div',{},el('div',{class:'l'},'Logos Memory · '+S.tr.toUpperCase()),el('div',{class:'cnt'},el('span',{class:'o'},n.slice(0,2)+','+n.slice(2)),el('span',{class:'m'},' // '+TOTAL)),chart(m),box);
 if(!c||!p){const nx=L&&L.items.find(r=>!S.done[r]);box.append(el('div',{class:'l',style:'color:#D5D9C4'},L?L.name:'No list'),el('div',{class:'h'},nx||'List complete'));
  if(nx){const b=el('button',{class:'btn'},'BEGIN NEXT VERSE');b.onclick=()=>{S.cur={ref:nx,start:t,len:3,rev:''};save();render()};box.append(b)}return w}
 const d=diff(t,c.start)+1;box.append(el('div',{class:'l',style:'color:#D5D9C4'},d>c.len?'Cycle finished':'Day '+d+' of '+c.len),el('div',{class:'h'},c.ref));
 if(c.rev===t){const tx=[];for(let i=p.v1;i<=p.v2;i++)tx.push(verse(p.b,p.c,i)||'');box.append(el('div',{class:'v'},tx.join(' ').trim()||'Text file missing. See README.'))}
 else{const b=el('button',{class:'btn'},'READ CHAPTER');b.onclick=()=>go('read');box.append(b)}
 if(p.v2>p.v1&&c.len<9)for(const k of[1,2]){const b=el('button',{class:'ghost',style:'color:#EEF0E2;border-color:#C1C5AF'},'EXTEND +'+k+' DAY'+(k>1?'S':''));b.onclick=()=>{c.len=Math.min(9,c.len+k);save();render()};box.append(b)}
 if(d>c.len){const b=el('button',{class:'btn'},'I HAVE MEMORIZED IT');b.onclick=()=>{S.done[c.ref]=1;S.cur=null;save();render()};box.append(b)}return w}
function readView(){const p=parse(S.cur.ref),t=today(),ch=TX[S.tr]?.[p.b]?.[p.c],tm=el('div',{class:'h',id:'tm'}),rv=el('button',{class:'btn',id:'rv'},'REVEAL MY VERSE'),bk=el('button',{class:'ghost'},'BACK');
 const txt=el('div',{class:'txt'});if(ch)Object.keys(ch).sort((a,b)=>a-b).forEach(k=>txt.append(el('sup',{},k),ch[k]+' '));else txt.append('Text file missing. See README.');
 bk.onclick=()=>go('mem');rv.onclick=()=>{S.cur.rev=t;save();go('mem')};window.tickRead=()=>{const s=S.rd[t]||0;tm.textContent=pad(Math.floor(s/60))+':'+pad(s%60);rv.disabled=s<GOAL};window.tickRead();
 return el('div',{},el('div',{class:'l'},'Read the whole chapter · counts at 5:00'),el('h1',{},p.b+' '+p.c),tm,txt,rv,bk)}
function calView(){const d=new Date(),y=d.getFullYear(),mo=d.getMonth(),g=el('div',{class:'cal'});for(const x of'SMTWTFS')g.append(el('div',{class:'l',style:'border:0'},x));
 for(let i=0;i<new Date(y,mo,1).getDay();i++)g.append(el('div',{style:'border:0'}));
 for(let i=1;i<=new Date(y,mo+1,0).getDate();i++){const k=y+'-'+pad(mo+1)+'-'+pad(i);g.append(el('div',{class:(S.secs[k]||0)>=GOAL?'hit':k===today()?'td':''},String(i)))}
 return el('div',{},el('div',{class:'l'},'Streak '+streak()+' days'),el('h1',{},d.toLocaleString('en',{month:'long',year:'numeric'})),g,el('p',{class:'l'},'Orange = 5+ minutes in the app'))}
function statsView(){const m=mem(),tot=Object.values(S.secs).reduce((a,b)=>a+b,0),row=(a,b)=>el('div',{class:'line row'},el('span',{class:'l'},a),el('span',{class:'h',style:'font-size:20px'},b));
 return el('div',{},el('div',{class:'l'},'Stats'),el('h1',{},'Progress'),row('Time memorizing',Math.floor(tot/3600)+'h '+pad(Math.floor(tot%3600/60))+'m'),row('Streak',streak()+' days'),row('Entries memorized',String(Object.keys(S.done).length)),row('Verses memorized',m.v+' / '+TOTAL),el('p',{class:'l'},'Quiz stats, chapters circle and reading stats arrive in later versions.'))}
function setView(){const sw=el('div',{class:'sw'},Object.keys(TR).map(k=>{const b=el('button',{class:S.tr===k?'on':''},k.toUpperCase());b.onclick=()=>{S.tr=k;save();render()};return b}));
 const sel=el('select',{id:'ls','aria-label':'Memory list'},LISTS.map(l=>{const o=el('option',{value:l.id},l.name+' ('+l.items.length+')');if(l.id===S.list)o.selected=true;return o}));
 sel.onchange=()=>{S.list=sel.value;if(S.cur&&!confirm('Switch list? Your current verse will be set aside.'))return render();S.cur=null;save();render()};
 const ex=el('button',{class:'btn'},'EXPORT PROGRESS');ex.onclick=()=>{const a=el('a',{href:URL.createObjectURL(new Blob([JSON.stringify(S)],{type:'application/json'})),download:'logos-memory-progress.json'});a.click()};
 const f=el('input',{type:'file',accept:'application/json',id:'im'}),im=el('button',{class:'ghost'},'IMPORT PROGRESS');im.onclick=()=>f.click();
 f.onchange=async()=>{try{const t=await f.files[0].text();if(t.length>2e6)throw 0;S=clean(JSON.parse(t));save();go('mem')}catch{alert('That file is not a Logos Memory backup.')}};
 const bk=el('button',{class:'ghost'},'BACK');bk.onclick=()=>go('mem');
 return el('div',{},el('div',{class:'l'},'Settings'),el('h1',{},'Preferences'),el('div',{class:'line'},el('div',{class:'l'},'Translation'),sw,el('div',{class:'l',style:'margin-top:8px'},TR[S.tr])),el('div',{class:'line'},el('label',{class:'l',for:'ls'},'Memory list'),sel),el('div',{class:'line'},el('div',{class:'l'},'Your progress (this device only)'),ex,im,f),bk)}
setInterval(()=>{if(document.visibilityState!=='visible')return;const t=today();S.secs[t]=(S.secs[t]||0)+1;if(view==='read'){S.rd[t]=(S.rd[t]||0)+1;window.tickRead&&window.tickRead()}if(S.secs[t]%10===0)save()},1000);
jget('data/lists.json').then(d=>{LISTS=Array.isArray(d.lists)?d.lists:[]}).catch(()=>{}).finally(render);
