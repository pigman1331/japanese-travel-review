{
const $=(s,r=document)=>r.querySelector(s),D=DATA,U=Object.fromEntries(D.units.map(u=>[u.id,u]));
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const ruby=t=>esc(t).replace(/\{([^|{}]+)\|([^|{}]+)\}/g,'<ruby>$1<rt>$2</rt></ruby>');
const ja=t=>`<span lang="ja">${ruby(t)}</span>`,plain=t=>t.replace(/\{([^|{}]+)\|([^|{}]+)\}/g,'$1'),kana=t=>t.replace(/\{([^|{}]+)\|([^|{}]+)\}/g,'$2');
const pl=a=>`<button class="pl" data-a="${a}" aria-label="播放發音"><svg viewBox="0 0 24 24"><path d="M6 3l15 9-15 9z"/></svg></button>`;
const line=(t,z,a,tag='')=>`<div class="ln">${pl(a)}<div>${tag?`<span class="tag">${esc(tag)}</span>`:''}${ja(t)}<p class="zh">${esc(z)}</p></div></div>`;
const pad=n=>String(n).padStart(2,'0'),iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,dt=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const today=()=>iso(new Date()),add=(s,n)=>{const d=dt(s);d.setDate(d.getDate()+n);return iso(d)};
const fmt=s=>{const d=dt(s);return `${d.getMonth()+1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`};
/* state: every item carries its own edit time so two devices can be merged */
const KEY='jp-review-1',base=()=>({done:Object.fromEntries(Object.entries(D.done).map(([k,d])=>[k,{d,t:1}])),cards:{},set:{per:6,cny:1,trip:'',furi:1,zh:1,slow:0,t:1}});
let S=base(),acct='',cloud=null;const lkey=()=>KEY+(acct?':'+acct:'');
/* anything that comes from outside (a pasted code, the cloud) is checked before it is merged */
const clean=v=>{const dd=/^(\d{4}-\d\d-\d\d)?$/,ok=g=>Object.fromEntries(Object.entries(v?.[g]||{}).filter(([,e])=>e&&dd.test(e.d)&&Number.isFinite(e.t)).map(([k,e])=>[k,g==='cards'?{b:Math.min(5,Math.max(0,e.b|0)),d:e.d,t:e.t}:{d:e.d,t:e.t}])),o={done:ok('done'),cards:ok('cards')},s=v?.set;
 if(s&&Number.isFinite(s.t))o.set={per:[3,4,5,6,7].includes(s.per)?s.per:6,cny:s.cny?1:0,trip:dd.test(s.trip)?s.trip:'',furi:s.furi?1:0,zh:s.zh?1:0,slow:s.slow?1:0,t:s.t};return o};
const merge=(a,b)=>{let ch=false;for(const g of['done','cards'])for(const[k,v]of Object.entries(b?.[g]||{}))if(!a[g][k]||v.t>a[g][k].t){a[g][k]={...v};ch=true}if(b?.set&&b.set.t>a.set.t){a.set={...a.set,...b.set};ch=true}return ch};
try{merge(S,JSON.parse(localStorage.getItem(lkey())))}catch{}
let ref=null,ready=false,tm=0;
const status=t=>{$('#st').textContent=t};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const push=async()=>{if(cloud)return cloud.sync();if(!ref||!ready)return;try{await ref.set({s:JSON.stringify(S)});status('進度已同步')}catch{status('只存在這台裝置')}};
const save=()=>{try{localStorage.setItem(lkey(),JSON.stringify(S))}catch{}clearTimeout(tm);tm=setTimeout(push,1200)};
const connect=async()=>{const c=window.claude;if(!c?.use&&window.FIREBASE)return account();if(!c?.use){status('只存在這台裝置');return}
 try{const[db,user]=await Promise.all([c.use('db'),c.use('user')]);const id=user&&await user.id();if(!db||!id){status('只存在這台裝置');return}
 ref=db.doc(`data/users/${id}/progress`);
 ref.onSnapshot(s=>{const v=s.exists?JSON.parse(s.data().s||'{}'):null;const ch=v&&merge(S,v);if(ch){try{localStorage.setItem(lkey(),JSON.stringify(S))}catch{}if(!busy)render()}
  if(s.metadata?.fromCache)return;const first=!ready;ready=true;status('進度已同步');if(first&&(!v||!same(v,S)))push()},()=>status('只存在這台裝置'))}catch{status('只存在這台裝置')}};
/* account: sign in with Google, progress follows the account (GitHub version only) */
const account=async()=>{const b=document.createElement('button');b.id='acct';b.textContent='用 Google 登入';b.disabled=true;$('#st').after(b);status('登入後可跨裝置同步');
 try{const{start}=await import('./sync.js');cloud=await start(window.FIREBASE,{
  enter(uid){if(acct===uid)return;const guest=acct?null:S;acct=uid;S=base();try{merge(S,clean(JSON.parse(localStorage.getItem(lkey()))))}catch{}if(guest)merge(S,guest);try{localStorage.setItem(lkey(),JSON.stringify(S));localStorage.removeItem(KEY)}catch{}render()},
  leave(){if(!acct)return;clearTimeout(tm);acct='';S=base();try{merge(S,clean(JSON.parse(localStorage.getItem(KEY))))}catch{}render()},
  read:()=>JSON.stringify(S),
  take(s,uid){if(uid!==acct)return;let v;try{v=clean(JSON.parse(s))}catch{return}if(merge(S,v)){try{localStorage.setItem(lkey(),JSON.stringify(S))}catch{}if(!busy)render()}},
  status,button:(t,on)=>{b.textContent=t;b.disabled=!on}})
  b.onclick=()=>cloud.toggle()}catch{status('登入功能載不到，進度先存在這台裝置')}};
/* audio: one file per unit; a clip is cut out and played as its own sound so slow mode keeps its pitch */
const bufs={},urls={},el=new Audio();let ac=null,cur=null,busy=false;
const load=u=>bufs[u]??=(async()=>{const r=await fetch(`audio/${u}.mp3`);if(!r.ok)throw 0;ac??=new(window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,1,24000);return ac.decodeAudioData(await r.arrayBuffer())})().catch(e=>{delete bufs[u];throw e});
const wav=(b,s,d)=>{const f=b.getChannelData(0).subarray(Math.max(0,Math.floor((s-.02)*b.sampleRate)),Math.floor((s+d+.12)*b.sampleRate)),v=new DataView(new ArrayBuffer(44+f.length*2)),w=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
 w(0,'RIFF');v.setUint32(4,36+f.length*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,b.sampleRate,true);v.setUint32(28,b.sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,f.length*2,true);
 f.forEach((x,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,x))*32767,true));return URL.createObjectURL(new Blob([v],{type:'audio/wav'}))};
let tok=0;
const play=async(a,btn)=>{const my=++tok;cur?.classList.remove('play');cur=btn;btn?.classList.add('play');
 try{const[u,s,d]=String(a).split(',');const k=String(a);if(!urls[k])urls[k]=wav(await load(u),+s,+d);if(my!==tok)return;el.src=urls[k];el.playbackRate=S.set.slow?.7:1;el.preservesPitch=true;await el.play();await new Promise(r=>{el.onended=r;el.onpause=r})}
 catch{if(my===tok)status('聲音沒有播出來，再按一次')}
 btn?.classList.remove('play')};
/* schedule */
const next=()=>D.L.find(l=>!S.done[l[0]]?.d);
const plan=()=>{const o={};let d=today();if(Object.values(S.done).some(x=>x.d===d))d=add(d,1);
 const wk=[[],[1],[1,4],[1,3,5],[1,2,4,5],[1,2,3,4,5],[1,2,3,4,5,6],[0,1,2,3,4,5,6]][S.set.per],off=x=>!wk.includes(dt(x).getDay())||(S.set.cny&&x>='2027-02-05'&&x<='2027-02-10');
 for(const l of D.L){const e=S.done[l[0]];if(e?.d){o[l[0]]=e.d;continue}while(off(d))d=add(d,1);o[l[0]]=d;d=add(d,1)}return o};
const STEP={p:[['暖身：上次說錯的句子',2],['示範：聽一次、照念一次',3],['句型操練：替換、轉換、擴充、問答',15],['角色扮演：放進情境用',10]],l:[['暖身複習',2],['聽力句：聽完馬上回應',13],['單字快問快答',10],['聽力句混合總練',5]],t:[['暖身複習',3],['跟讀範例對話',7],['實戰任務：不看提示、不說中文',15],['說錯的句子重說',5]],r:[['暖身複習',2],['快問快答或模擬任務',18],['不熟的句子重練',10]]};
const KIND={p:'句型',l:'聽力＋單字',t:'實戰',r:'複習'};
const name=l=>U[l[1]]?`${l[1]} 第 ${l[0].split('-')[1]} 天`:`${D.R[l[1]][0]} 第 ${l[0].split('-')[1]} 天`;
const toggle=(id,on)=>{S.done[id]={d:on?today():'',t:Date.now()};save();render()};
/* cards */
const GAP=[0,1,3,7,14,30],cid=(u,w)=>u.id+':'+plain(w[0]),open=()=>{const n=next();const i=n?D.L.indexOf(n):D.L.length;return new Set(D.L.slice(0,i+1).map(l=>l[1]).concat(D.L.filter(l=>S.done[l[0]]?.d).map(l=>l[1])))};
const deck=f=>D.units.filter(u=>f==='due'?open().has(u.id):f==='all'||u.id===f).flatMap(u=>u.v.map(w=>({k:cid(u,w),w,u:u.id}))).filter(c=>f!=='due'||!S.cards[c.k]||S.cards[c.k].d<=today());
const shuf=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
let V={cd:{f:'due',dir:'z',q:null,i:0,show:false,mode:'c',s:''},dr:{f:null,q:null,i:0,step:0},g:{s:''}};
const uopts=(sel,pre='')=>pre+D.units.map(u=>`<option value="${u.id}"${sel===u.id?' selected':''}>${u.id} ${esc(u.t)}</option>`).join('');
const toggles=()=>`<div class="row" style="margin:14px 0"><button data-t="furi" class="${S.set.furi?'on':''}" aria-pressed="${!!S.set.furi}">假名</button><button data-t="zh" class="${S.set.zh?'on':''}" aria-pressed="${!!S.set.zh}">中文</button><button data-t="slow" class="${S.set.slow?'on':''}" aria-pressed="${!!S.set.slow}">慢速發音</button></div>`;
const views={
today(){const n=next(),p=plan(),left=D.L.filter(l=>!S.done[l[0]]?.d).length,done=D.L.length-left,due=deck('due').length,end=D.L.map(l=>p[l[0]]).sort().pop();
 let h=`<div class="stats"><div><b>${done}／${D.L.length}</b><span>堂課完成</span></div><div><b>${left*.5}</b><span>小時上課還沒上</span></div><div><b>${left?fmt(end).split('（')[0]:'完成'}</b><span>預計上完</span></div><div><b>${due}</b><span>張單字卡今天要複習</span></div></div>`;
 if(n){const u=U[n[1]],k=n[2],pi=+n[0].split('-')[1]-1,st=STEP[k];
  h+=`<h2>${fmt(p[n[0]])}這堂課，30 分鐘</h2><div class="steps">${st.map(([t,m])=>`<div><b>${m} 分</b><span><i style="width:${m/18*100}%"></i><em>${t}</em></span></div>`).join('')}</div>
  <div class="row"><button class="go" data-go="${u?'drill':'drill'}" data-f="${u?(k==='p'?u.id+':'+pi:k==='l'?u.id+':l':u.id):'mix'}">開始操練</button>${u?`<button data-h="u-${u.id}">看單元內容</button>`:''}<button data-done="${n[0]}">標記這堂上完</button></div>`;
  if(u&&k==='p'){const q=u.p[pi];h+=`<div class="pat"><h3>${ja(q.j)}</h3><p>${esc(q.z)}。${esc(q.w)}</p>${line(q.e[0],q.e[1],q.e[2],'示範')}</div>`}
  if(u&&k==='t')h+=`<div class="task">${esc(u.m)}</div>`;if(!u)h+=`<div class="task">${esc(n[3])}</div>`}
 else h+='<h2>全部上完了，出發吧</h2>';
 h+=`<h2>${D.pub?'常見錯誤句':'你常說錯的句子'}</h2>${toggles()}${D.weak.map(w=>`<div class="ln">${pl(w[4])}<div><span class="${w[0][0]==='（'?'tag':'x'}">${esc(w[0])}</span><br>${ja(w[1])}<p class="zh">${esc(w[2])}</p><p>${esc(w[3])}</p></div></div>`).join('')}`;return h},
plan(){const p=plan(),n=next(),left=D.L.filter(l=>!S.done[l[0]]?.d),end=left.length?p[left[left.length-1][0]]:today(),lim=S.set.trip||'2027-05-01',late=end>lim,ids=[...new Set(D.L.map(l=>l[1]))];
 let h=`<h2>${left.length?`照這個速度，${dt(end).getFullYear()} 年 ${fmt(end)}上完`:'全部上完了'}</h2><p>剩 ${left.length} 堂，上課 ${left.length*.5} 小時，加上每天 10 分鐘複習約 ${Math.round(left.length/6*10)/10} 小時。${late?`<b style="color:var(--red)">會超過${S.set.trip?'出發日':' 5 月 1 日'}，建議每週多上一天。</b>`:''}</p>
 <div class="row" style="align-items:end;margin:14px 0"><label class="f">每週上幾天<select id="per">${[3,4,5,6,7].map(x=>`<option${x===+S.set.per?' selected':''}>${x}</option>`).join('')}</select></label><label class="f">出發日<input type="date" id="trip" value="${esc(S.set.trip)}"></label><button data-t="cny" class="${S.set.cny?'on':''}" aria-pressed="${!!S.set.cny}">春節 2/5–2/10 休息</button></div><p>漏上了不用補排，沒打勾的課會從今天起自動往後排。</p>`;
 let st='';for(const id of ids){const u=U[id],ls=D.L.filter(l=>l[1]===id),dn=ls.filter(l=>S.done[l[0]]?.d).length,s=u?(u.st==='補充'?'補充單元':u.st):'';if(s&&s!==st){st=s;h+=`<h3>${esc(s)}</h3>`}
  const ds=ls.map(l=>p[l[0]]).sort();
  h+=`<details${n&&n[1]===id?' open':''}><summary><b>${id}</b><span>${esc(u?u.t:D.R[id].join('：'))}<small>${fmt(ds[0])}到${fmt(ds[4])}</small></span><em>${dn}／5</em></summary>${ls.map(l=>`<label class="day${S.done[l[0]]?.d?' ok':n===l?' nx':''}"><input type="checkbox" data-l="${l[0]}"${S.done[l[0]]?.d?' checked':''}><time>${fmt(p[l[0]])}</time><span>${KIND[l[2]]}：${u&&l[2]==='p'?`<span lang="ja">${esc(l[3])}</span>`:esc(l[2]==='t'?u.m:l[3])}</span></label>`).join('')}${u?`<p><a href="#u-${id}">打開單元內容</a></p>`:''}</details>`}
 h+=`<h2>搬移進度</h2><p>複製進度碼，到另一台裝置或另一個網址貼上，兩邊的紀錄會合併。</p><div class="row"><button id="ex">複製進度碼</button></div><label class="f" style="margin-top:12px">貼上進度碼<textarea id="code" rows="3"></textarea></label><div class="row" style="margin-top:10px"><button id="im">匯入</button><span id="imr" role="status"></span></div>`;
 return h},
unit(id){const u=U[id];return `<p style="margin-top:18px"><a href="#plan">回課程表</a></p><h2 style="margin-top:8px">${id} ${esc(u.t)}</h2><p>${esc(u.goal)}</p>${toggles()}<div class="row"><button class="go" data-go="drill" data-f="${id}">操練這個單元</button><button data-go="cards" data-f="${id}">這單元的單字卡</button></div>
 ${u.p.map((p,i)=>`<section class="pat"><h3>${ja(p.j)}</h3><p>${esc(p.z)}。${esc(p.w)}</p>${line(p.e[0],p.e[1],p.e[2],'示範')}${p.s.map(s=>line(s[2],s[3],s[4],'替換')).join('')}${p.x.map(x=>line(x[1],x[2],x[3],x[0])).join('')}</section>`).join('')}
 <h2>聽力句和怎麼回</h2>${u.l.map(l=>`<div class="ln">${pl(l[4])}<div>${ja(l[0])}<p class="zh">${esc(l[1])}</p></div></div><div class="ln" style="margin-left:28px">${pl(l[5])}<div><span class="tag">回</span>${ja(l[2])}<p class="zh">${esc(l[3])}</p></div></div>`).join('')}
 <h2>範例對話</h2><p>深藍色是你的台詞。</p><div class="dlg">${u.d.map(d=>`<div class="m ${d[0]}">${pl(d[3])}<div>${ja(d[1])}<p class="zh">${esc(d[2])}</p></div></div>`).join('')}</div>
 <h2>實戰任務</h2><div class="task">${esc(u.m)}</div>
 <h2>文法重點</h2>${u.g.map(gram).join('')}
 <h2>單字</h2><div class="tb">${u.v.map(w=>line(w[0],w[1],w[2])).join('')}</div>`},
drill(){const d=V.dr;if(!d.f){const n=next();d.f=n&&U[n[1]]?n[1]:'mix'}if(!d.q){d.q=items(d.f);d.i=0;d.step=0}
 const b=d.f.split(':')[0];let h=`<h2>句型操練</h2><div class="row"><select id="df" aria-label="練習範圍"><option value="mix"${b==='mix'?' selected':''}>已上過的混合 20 題</option><option value="weak"${b==='weak'?' selected':''}>常說錯的句子</option>${uopts(b)}</select>`;
 if(U[b])h+=`<select id="dp" aria-label="練習內容"><option value="${b}">全部</option>${U[b].p.map((p,i)=>`<option value="${b}:${i}"${d.f===b+':'+i?' selected':''}>句型 ${i+1} ${esc(plain(p.j))}</option>`).join('')}<option value="${b}:l"${d.f===b+':l'?' selected':''}>聽力應答</option></select>`;
 h+='</div>';const q=d.q[d.i];
 if(!q)return h+`<div class="card"><div class="big">這輪練完了</div><p class="hint">共 ${d.n0||d.q.length} 題</p></div><div class="btns"><button class="go" data-x="again">再練一輪</button></div>`;
 h+=`<p>第 ${d.i+1} 題，共 ${d.q.length} 題</p><div class="card"><span class="tag">${esc(q.k)}</span>`;
 if(q.lis){h+=`<div class="row" style="justify-content:center">${pl(q.pa)}</div>`;if(d.step)h+=`<div class="big">${ja(q.lis)}</div><p>${esc(q.lz)}</p><p class="tag">你可以這樣回</p><div class="big">${ja(q.a)}</div><p>${esc(q.z)}</p><div class="row" style="justify-content:center">${pl(q.au)}</div>`;else h+='<p class="hint">聽完，馬上用日文回</p>'}
 else{h+=`<div class="big">${esc(q.z)}</div>`;if(q.w&&!d.step)h+=`<p class="hint">提示：${ja(q.w)}</p>`;if(d.step)h+=`<div class="big">${ja(q.a)}</div>${q.n?`<p class="hint">${esc(q.n)}</p>`:''}<div class="row" style="justify-content:center">${pl(q.au)}</div>`;else h+='<p class="hint">大聲說出整句日文</p>'}
 h+=`${d.step===2?'<p><b>很好，同一句再說一次</b></p>':''}</div><div class="btns">`;
 h+=d.step===0?'<button class="go" data-x="show">看答案</button>':d.step===1?'<button data-x="bad">說錯了，等一下再出</button><button class="go" data-x="ok">說對了</button>':'<button class="go" data-x="next">說完第二次，下一題</button>';
 return h+`</div>${toggles()}`},
cards(){const c=V.cd;if(!c.q){c.q=shuf(deck(c.f));c.i=0;c.show=false}
 let h=`<h2>單字卡</h2><div class="row"><select id="cf" aria-label="單字範圍"><option value="due"${c.f==='due'?' selected':''}>今天要複習</option><option value="all"${c.f==='all'?' selected':''}>全部單字</option>${uopts(c.f)}</select><button data-cm="c" class="${c.mode==='c'?'on':''}">翻卡</button><button data-cm="l" class="${c.mode==='l'?'on':''}">列表</button>${c.mode==='c'?`<button data-dir>${c.dir==='z'?'看中文說日文':'聽日文想中文'}</button>`:''}</div>`;
 if(c.mode==='l'){h+=`<p style="margin-top:12px"><input type="search" id="cs" placeholder="搜尋中文、漢字或假名" aria-label="搜尋單字" value="${esc(c.s)}" style="width:100%"></p>${toggles()}<div id="cl">${clist()}</div>`;return h}
 const q=c.q[c.i];if(!q)return h+`<div class="card"><div class="big">${c.q.length?'這疊複習完了':'今天沒有要複習的卡'}</div><p class="hint">選「全部單字」或某個單元可以繼續練。</p></div>`;
 const b=S.cards[q.k]?.b||0;h+=`<p>還有 ${c.q.length-c.i} 張</p><div class="card"><span class="tag">${q.u}</span>`;
 h+=c.dir==='z'?`<div class="big">${esc(q.w[1])}</div>${c.show?`<div class="big">${ja(q.w[0])}</div><div class="row" style="justify-content:center">${pl(q.w[2])}</div>`:'<p class="hint">先說出日文</p>'}`:`<div class="row" style="justify-content:center">${pl(q.w[2])}</div>${c.show?`<div class="big">${ja(q.w[0])}</div><div class="big">${esc(q.w[1])}</div>`:'<p class="hint">聽發音，想意思</p>'}`;
 return h+`</div><div class="btns">${c.show?`<button data-c="0">不會，今天再考</button><button data-c="1">有點卡，明天</button><button class="go" data-c="2">會了，${GAP[Math.min(b+1,5)]} 天後</button>`:'<button class="go" data-c="show">翻面</button>'}</div>`},
grammar(){return `<h2>文法、數字和量詞</h2><input type="search" id="gs" placeholder="搜尋，例如：助詞、量詞、過去" aria-label="搜尋文法" value="${esc(V.g.s)}" style="width:100%">${toggles()}<div id="gl">${glist()}</div>`}
};
const gram=g=>`<h3>${ja(g[0])}</h3><p>${ruby(g[1])}</p>${line(g[2],g[3],g[4])}`;
const glist=()=>{const s=V.g.s.trim(),hit=(...a)=>!s||a.some(x=>plain(x).includes(s)||kana(x).includes(s));
 const a=D.refs.map(r=>{const m=hit(r.t,r.n)?r.r:r.r.filter(w=>hit(w[0],w[1]));return m.length?`<details${s?' open':''}><summary style="grid-template-columns:minmax(0,1fr) auto"><span>${esc(r.t)}<small>${esc(r.n)}</small></span><em>${m.length} 個</em></summary><div class="tb">${m.map(w=>line(w[0],w[1],w[2])).join('')}</div></details>`:''}).join('');
 const b=D.units.map(u=>{const m=u.g.filter(g=>hit(...g.slice(0,4)));return m.length?`<div class="pat"><h3>${u.id} ${esc(u.t)}</h3></div>${m.map(gram).join('')}`:''}).join('');
 return (a?`<h3>速查表</h3>${a}`:'')+(b?`<h3>各單元文法</h3>${b}`:'')||'<p class="empty">找不到，換個字試試。</p>'};
const clist=()=>{const c=V.cd,s=c.s.trim();const r=D.units.filter(u=>c.f==='due'?open().has(u.id):c.f==='all'||u.id===c.f).map(u=>[u,u.v.filter(w=>!s||w[1].includes(s)||plain(w[0]).includes(s)||kana(w[0]).includes(s))]).filter(x=>x[1].length);
 return r.map(([u,v])=>`<h3>${u.id} ${esc(u.t)}</h3><div class="tb">${v.map(w=>line(w[0],w[1],w[2])).join('')}</div>`).join('')||'<p class="empty">找不到，換個字試試。</p>'};
const items=f=>{const[id,s]=f.split(':');
 const pi=p=>[{k:'示範',z:p.e[1],a:p.e[0],au:p.e[2]},...p.s.map(s=>({k:'替換',z:s[3],w:s[0],a:s[2],au:s[4]})),...p.x.map(x=>({k:x[0],z:x[2],a:x[1],au:x[3]}))],li=u=>u.l.map(l=>({k:'聽力應答',lis:l[0],lz:l[1],a:l[2],z:l[3],pa:l[4],au:l[5]}));
 const wk=D.weak.map(w=>({k:'常說錯',z:w[2],a:w[1],n:w[3],au:w[4]}));
 if(id==='weak')return shuf(wk);
 if(id==='mix'){const us=[...new Set(D.L.filter(l=>S.done[l[0]]?.d).map(l=>l[1]))].filter(x=>U[x]);const all=us.flatMap(x=>[...D.L.filter(l=>l[1]===x&&l[2]==='p'&&S.done[l[0]]?.d).flatMap(l=>pi(U[x].p[+l[0].split('-')[1]-1])),...(S.done[x+'-4']?.d?li(U[x]):[])]);return shuf([...shuf(all).slice(0,16),...shuf(wk).slice(0,4)])}
 const u=U[id];return s==='l'?li(u):s!=null?pi(u.p[+s]):[...u.p.flatMap(pi),...li(u)]};
const sign=()=>{const n=next()||D.L[D.L.length-1],i=D.L.indexOf(n),lab=l=>l?`${name(l)}`:'—',u=U[n[1]];
 $('#sign').innerHTML=`<div class="sign"><div class="n"><span>${name(n)}・${KIND[n[2]]}</span><b${n[2]==='p'?' lang="ja"':''}>${n[2]==='p'?esc(n[3]):esc(u?u.t:D.R[n[1]][1])}</b><span>${esc(n[2]==='p'?u.p[+n[0].split('-')[1]-1].z:n[2]==='r'?n[3]:n[3])}</span></div><div class="b"></div><div class="s"><div><small>上一站</small>${lab(D.L[i-1])}</div><div><small>下一站</small>${lab(D.L[i+1])}</div></div></div>`};
const render=()=>{const h=location.hash.slice(1),id=h.startsWith('u-')&&U[h.slice(2)]?h.slice(2):null,v=id?'unit':views[h]&&h!=='unit'?h:'today';busy=v==='drill'||v==='cards';
 document.body.classList.toggle('nofuri',!S.set.furi);document.body.classList.toggle('nozh',!S.set.zh);
 $('#sign').hidden=v!=='today';if(v==='today')sign();$('#m').innerHTML=views[v](id)+'<footer>發音：VOICEVOX:四国めたん、VOICEVOX:玄野武宏（合成語音）。</footer>';
 for(const a of $('#nav').children){const on=a.hash==='#'+(id?'plan':v);a.classList.toggle('on',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')}};
const auto=()=>{const b=$('.card .pl:last-of-type');const all=document.querySelectorAll('.card .pl');const x=all[all.length-1]||b;if(x)play(x.dataset.a,x)};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const x=b.dataset,d=V.dr,c=V.cd;
 if(x.a)return void play(x.a,b);
 if(b.id==='ex'){const v=JSON.stringify(S);$('#code').value=v;navigator.clipboard?.writeText(v).then(()=>{$('#imr').textContent='已複製'},()=>{$('#code').select();$('#imr').textContent='請手動複製上面的文字'});return}
 if(b.id==='im'){let m='進度碼不完整，請重新複製';try{const v=JSON.parse($('#code').value.trim());if(!v.done||!v.cards)throw 0;const x=clean(v);merge(S,{done:x.done,cards:x.cards});save();render();m='匯入完成'}catch{}$('#imr').textContent=m;return}
 if(x.t){S.set[x.t]=S.set[x.t]?0:1;S.set.t=Date.now();save();return render()}
 if(x.h){location.hash=x.h;return}
 if(x.done)return toggle(x.done,true);
 if(x.go){if(x.go==='drill')V.dr={f:x.f,q:null,i:0,step:0};else V.cd={...c,f:x.f,q:null,mode:'c'};location.hash==='#'+x.go?render():location.hash=x.go;return}
 if(x.x){const q=d.q[d.i];if(x.x==='show'){d.step=1;render();return auto()}if(x.x==='ok'){d.step=2;render();return auto()}
  if(x.x==='bad'){d.q.splice(Math.min(d.i+4,d.q.length),0,q);d.i++;d.step=0}if(x.x==='next'){d.i++;d.step=0}if(x.x==='again')d.q=null;render();if(d.q[d.i]?.lis)auto();return}
 if(x.cm){c.mode=x.cm;return render()}
 if('dir' in x){c.dir=c.dir==='z'?'j':'z';c.show=false;render();if(c.dir==='j')auto();return}
 if(x.c){const q=c.q[c.i];if(x.c==='show'){c.show=true;render();if(c.dir==='z')auto();return}
  const old=S.cards[q.k]?.b||0,b2=x.c==='2'?Math.min(old+1,5):x.c==='1'?1:0;S.cards[q.k]={b:b2,d:add(today(),GAP[b2]),t:Date.now()};save();if(x.c==='0')c.q.push(q);c.i++;c.show=false;render();if(c.dir==='j')auto()}
});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.l)return toggle(t.dataset.l,t.checked);
 if(t.id==='per'||t.id==='trip'){S.set[t.id]=t.id==='per'?+t.value:t.value;S.set.t=Date.now();save();render()}
 if(t.id==='df'||t.id==='dp'){V.dr={f:t.value,q:null,i:0,step:0};render()}
 if(t.id==='cf'){V.cd={...V.cd,f:t.value,q:null};render()}});
document.addEventListener('input',e=>{if(e.target.id==='gs'){V.g.s=e.target.value;$('#gl').innerHTML=glist()}if(e.target.id==='cs'){V.cd.s=e.target.value;$('#cl').innerHTML=clist()}});
addEventListener('hashchange',()=>{render();scrollTo(0,0)});
render();connect();
}
