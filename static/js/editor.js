// Map studio: GIS-style layout composer with high-resolution PNG export (Arc 1960 / UTM 37S)
(()=>{const $=id=>document.getElementById(id);let CAT,LY,VEC,BH=null,imgs={},full=GW.can('editor'),tool='move',drag=null,view=1;
const PAPER={A4L:[297,210],A4P:[210,297],A3L:[420,297],A3P:[297,420]};
const S={layer:'mlp_zones',layout:'4',epoch:'2025',panels:[],paper:'A4L',dpi:300,title:'',sub:'',author:'Kimathi Joram',proj:'Arc 1960 / UTM Zone 37S',
 el:{frame:true,ticks:true,grid:false,north:true,scale:true,legend:true,aoi:true,streams:false,lineaments:false,boreholes:false,labels:true},legT:'',legL:{},ann:[]};
const TG=[['frame','Neat line'],['ticks','Coordinates'],['grid','Grid lines'],['north','North arrow'],['scale','Scale bar'],['legend','Legend'],['aoi','Boundary'],['streams','Streams'],['lineaments','Lineaments'],['labels','Panel labels']].concat(GW.can('boreholes')?[['boreholes','Boreholes']]:[]);
const YC=[['dry','#d7191c','Dry'],['lt1','#fdae61','< 1 m³/h'],['1to3','#a6d96a','1–3 m³/h'],['3to6','#1a9641','3–6 m³/h'],['gt6','#00441b','> 6 m³/h']];
const key=(id,e)=>`${id}_${e.replace('–','-')}`;
function load(src){return imgs[src]||(imgs[src]=new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src}))}
const srcOf=(id,e)=>full?`/editor-src/${key(id,e)}.png`:`/static/editor_prev/${key(id,e)}.webp`;
async function init(){CAT=await (await fetch('/static/data/catalog.json')).json();LY=Object.fromEntries(CAT.layers.map(l=>[l.id,l]));VEC=await (await fetch('/static/data/vectors_utm.json')).json();
 const g={};CAT.layers.forEach(l=>(g[l.group]=g[l.group]||[]).push(l));$('eLayer').innerHTML=Object.entries(g).map(([k,ls])=>`<optgroup label="${k}">${ls.map(l=>`<option value="${l.id}">${GW.esc(l.label)}</option>`).join('')}</optgroup>`).join('');
 $('eToggles').innerHTML=TG.map(([k,t])=>`<label><input type="checkbox" data-k="${k}"> ${t}</label>`).join('');
 const h=new URLSearchParams(location.hash.slice(1));if(h.get('layer')&&LY[h.get('layer')])S.layer=h.get('layer');
 if(h.get('pt')){const[x,y]=h.get('pt').split(',').map(Number);S.ann.push({type:'symbol',sym:'pin',x,y,size:18,color:'#d7191c'},{type:'text',text:'Site',x:x+600,y:y+600,size:12,color:'#13201a'})}
 if(!full)$('eLock').hidden=false;setLayer(S.layer,h.get('ep'));bind();loadSaved();fit()}
function setLayer(id,ep){S.layer=id;const l=LY[id];$('eLayer').value=id;S.layout=l.epochs.length>=4?'4':'1';S.epoch=ep&&l.epochs.includes(ep)?ep:l.epochs[l.epochs.length-1];S.panels=l.epochs.slice(-4);
 S.title=l.label+(l.epochs.length>=4&&S.layout==='4'?' '+l.epochs[0]+'–'+l.epochs[l.epochs.length-1]:(l.epochs[0]!=='static'&&S.layout==='1'?' '+S.epoch:''));S.legT=l.kind==='class'?l.label.replace(/ \d{4}.*$/,''):(l.unit?`${l.label} (${l.unit})`:l.label);S.legL={};sync()}
function sync(){const l=LY[S.layer];$('eLayout').value=S.layout;$('eLayout').querySelector('[value="4"]').disabled=l.epochs.length<4;$('eLayout').querySelector('[value="2"]').disabled=l.epochs.length<2;
 $('eEpoch').innerHTML=l.epochs.map(e=>`<option ${e===S.epoch?'selected':''}>${e}</option>`).join('');$('eEpoch').disabled=S.layout!=='1';
 $('ePanels').innerHTML=S.layout==='2'?[0,1].map(i=>`<select class="inp" data-p="${i}">${l.epochs.map(e=>`<option ${S.panels[i]===e?'selected':''}>${e}</option>`).join('')}</select>`).join('<span style="align-self:center">vs</span>'):'';
 if(S.layout==='2'&&S.panels.length<2)S.panels=[l.epochs[0],l.epochs[l.epochs.length-1]];
 document.querySelectorAll('#ePanels select').forEach(s=>s.onchange=()=>{S.panels[+s.dataset.p]=s.value;draw()});
 ['eTitle','eSub','eAuthor','eProj','eLegT'].forEach((id,i)=>$(id).value=S[['title','sub','author','proj','legT'][i]]);$('ePaper').value=S.paper;$('eDpi').value=S.dpi;
 document.querySelectorAll('#eToggles input').forEach(c=>c.checked=!!S.el[c.dataset.k]);
 $('eLegItems').innerHTML=l.kind==='class'?l.classes.labels.map((t,i)=>`<div><i style="background:${l.classes.colors[i]}"></i><input class="inp" data-i="${i}" value="${GW.esc(S.legL[i]??t)}"></div>`).join(''):'<span style="color:var(--mut);font-size:13px">Colour ramp with min / max values</span>';
 document.querySelectorAll('#eLegItems input').forEach(x=>x.oninput=()=>{S.legL[x.dataset.i]=x.value;draw()});annList();draw()}
function bind(){$('eLayer').onchange=e=>setLayer(e.target.value);$('eLayout').onchange=e=>{S.layout=e.target.value;const l=LY[S.layer];S.panels=S.layout==='2'?[l.epochs[0],l.epochs[l.epochs.length-1]]:l.epochs.slice(-4);sync()};
 $('eEpoch').onchange=e=>{S.epoch=e.target.value;draw()};$('ePaper').onchange=e=>{S.paper=e.target.value;fit()};$('eDpi').onchange=e=>{S.dpi=+e.target.value;if(S.dpi===600&&S.paper.startsWith('A3')){S.dpi=300;$('eDpi').value=300;GW.toast('600 dpi is limited to A4')}info()};
 [['eTitle','title'],['eSub','sub'],['eAuthor','author'],['eProj','proj'],['eLegT','legT']].forEach(([id,k])=>$(id).oninput=e=>{S[k]=e.target.value;draw()});
 $('eToggles').onchange=e=>{S.el[e.target.dataset.k]=e.target.checked;if(e.target.dataset.k==='boreholes'&&e.target.checked&&!BH)loadBH();draw()};
 document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{tool=b.dataset.tool;document.querySelectorAll('[data-tool]').forEach(x=>x.classList.toggle('on',x===b))});
 $('eFit').onclick=fit;window.onresize=fit;$('eExport').onclick=exportPNG;$('eSave').onclick=save;$('eLoad').onchange=openSaved;
 const cv=$('cv');cv.onmousedown=down;cv.onmousemove=move;window.onmouseup=()=>{if(drag){drag=null;annList()}};
 cv.addEventListener('touchstart',e=>{down(e.touches[0]);e.preventDefault()},{passive:false});cv.addEventListener('touchmove',e=>{move(e.touches[0]);e.preventDefault()},{passive:false});cv.addEventListener('touchend',()=>{drag=null})}
async function loadBH(){if(!GW.can('boreholes'))return;BH=(await GW.api('/api/bh-layer')).features.map(f=>{const[x,y]=GEO.toUTM(...f.geometry.coordinates);return{x,y,c:f.properties.c}});draw()}
// ---------------- layout geometry (mm)
const EXT=()=>{const u=CAT.utm;return{x0:u.x0,x1:u.x0+u.w*u.res,y0:u.y0-u.h*u.res,y1:u.y0}};
function geom(){const[W,H]=PAPER[S.paper],m=8,top=S.sub?24:18,foot=9,land=W>H,legW=S.el.legend?(land?62:0):0,legH=S.el.legend&&!land?52:0;
 const area={x:m+2,y:m+top,w:W-2*m-4-legW-(legW?4:0),h:H-2*m-top-foot-legH-(legH?4:0)},n=+S.layout,cols=n===1?1:(n===2?(land?2:1):2),rows=n===1?1:(n===2?(land?1:2):2),gap=6;
 const e=EXT(),asp=(e.x1-e.x0)/(e.y1-e.y0);let pw=(area.w-gap*(cols-1))/cols,ph=(area.h-gap*(rows-1))/rows;const tick=S.el.ticks?7:0;pw-=tick;ph-=tick;
 if(pw/ph>asp)pw=ph*asp;else ph=pw/asp;const tw=cols*(pw+tick)+gap*(cols-1),th=rows*(ph+tick)+gap*(rows-1),ox=area.x+(area.w-tw)/2,oy=area.y+(area.h-th)/2;
 const eps=n===1?[S.epoch]:S.panels.slice(0,n),panels=eps.map((ep,i)=>({ep,x:ox+(i%cols)*(pw+tick+gap)+tick,y:oy+Math.floor(i/cols)*(ph+tick+gap),w:pw,h:ph}));
 const leg=legW?{x:W-m-legW-3,y:m+top,w:legW,h:H-2*m-top-foot-2}:legH?{x:m+2,y:H-m-foot-legH,w:W-2*m-4,h:legH}:null;return{W,H,m,top,foot,panels,leg}}
// ---------------- drawing
async function render(ctx,k){const G=geom(),l=LY[S.layer],e=EXT(),mm=v=>v*k;ctx.save();ctx.fillStyle='#fff';ctx.fillRect(0,0,mm(G.W),mm(G.H));
 const font=(sz,b)=>`${b?'bold ':''}${mm(sz*0.3528)}px "Times New Roman",Times,serif`;
 if(S.el.frame){ctx.strokeStyle='#000';ctx.lineWidth=mm(0.6);ctx.strokeRect(mm(G.m),mm(G.m),mm(G.W-2*G.m),mm(G.H-2*G.m))}
 ctx.fillStyle='#000';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=font(G.W>300?22:16,true);ctx.fillText((S.title||'').toUpperCase(),mm(G.W/2),mm(G.m+8));
 if(S.sub){ctx.font=font(G.W>300?13:10.5);ctx.fillText(S.sub,mm(G.W/2),mm(G.m+15.5))}
 ctx.lineWidth=mm(0.3);ctx.beginPath();ctx.moveTo(mm(G.m+6),mm(G.m+G.top-3));ctx.lineTo(mm(G.W-G.m-6),mm(G.m+G.top-3));ctx.moveTo(mm(G.m+6),mm(G.H-G.m-G.foot+1.5));ctx.lineTo(mm(G.W-G.m-6),mm(G.H-G.m-G.foot+1.5));ctx.stroke();
 ctx.font=font(9);ctx.textAlign='left';ctx.fillText(S.proj||'',mm(G.m+6),mm(G.H-G.m-G.foot/2+1));ctx.textAlign='right';ctx.fillText(S.author?'Prepared by: '+S.author:'',mm(G.W-G.m-6),mm(G.H-G.m-G.foot/2+1));
 const ABC='abcdefgh';
 for(let i=0;i<G.panels.length;i++){const p=G.panels[i],X=x=>mm(p.x+(x-e.x0)/(e.x1-e.x0)*p.w),Y=y=>mm(p.y+(e.y1-y)/(e.y1-e.y0)*p.h);let I;try{I=await load(srcOf(S.layer,p.ep))}catch(err){continue}
  ctx.save();ctx.beginPath();ctx.rect(mm(p.x),mm(p.y),mm(p.w),mm(p.h));ctx.clip();ctx.imageSmoothingEnabled=false;ctx.drawImage(I,mm(p.x),mm(p.y),mm(p.w),mm(p.h));
  if(S.el.grid){ctx.strokeStyle='rgba(0,0,0,.25)';ctx.lineWidth=mm(0.15);ctx.beginPath();for(let x=Math.ceil(e.x0/1e4)*1e4;x<e.x1;x+=1e4){ctx.moveTo(X(x),mm(p.y));ctx.lineTo(X(x),mm(p.y+p.h))}for(let y=Math.ceil(e.y0/1e4)*1e4;y<e.y1;y+=1e4){ctx.moveTo(mm(p.x),Y(y));ctx.lineTo(mm(p.x+p.w),Y(y))}ctx.stroke()}
  const line=(pts,c,w)=>{ctx.strokeStyle=c;ctx.lineWidth=mm(w);ctx.beginPath();pts.forEach((q,j)=>j?ctx.lineTo(X(q[0]),Y(q[1])):ctx.moveTo(X(q[0]),Y(q[1])));ctx.stroke()};
  if(S.el.streams)VEC.streams.forEach(s=>line(s,'#1f5fbf',0.18));if(S.el.lineaments)VEC.lineaments.forEach(s=>line(s,'#c00000',0.3));if(S.el.aoi)line(VEC.aoi,'#000',0.45);
  if(S.el.boreholes&&BH)BH.forEach(b=>{const c=YC.find(z=>z[0]===b.c);ctx.fillStyle=c[1];ctx.strokeStyle='#000';ctx.lineWidth=mm(0.12);ctx.beginPath();ctx.arc(X(b.x),Y(b.y),mm(0.9),0,7);ctx.fill();ctx.stroke()});
  S.ann.filter(a=>a.x!==undefined).forEach(a=>drawAnn(ctx,a,X(a.x),Y(a.y),mm));
  if(!full){ctx.save();ctx.translate(mm(p.x+p.w/2),mm(p.y+p.h/2));ctx.rotate(-0.5);ctx.fillStyle='rgba(20,83,45,.18)';ctx.font=`bold ${mm(p.w/16)}px Inter,Arial`;ctx.textAlign='center';ctx.fillText('PREVIEW · Groundwise AI',0,0);ctx.restore()}
  ctx.restore();ctx.strokeStyle='#000';ctx.lineWidth=mm(0.3);ctx.strokeRect(mm(p.x),mm(p.y),mm(p.w),mm(p.h));
  if(S.el.ticks){ctx.fillStyle='#000';ctx.font=font(6.2);ctx.lineWidth=mm(0.2);ctx.textAlign='center';ctx.textBaseline='top';
   for(let x=Math.ceil(e.x0/1e4)*1e4;x<e.x1;x+=1e4){ctx.beginPath();ctx.moveTo(X(x),mm(p.y+p.h));ctx.lineTo(X(x),mm(p.y+p.h+1));ctx.moveTo(X(x),mm(p.y));ctx.lineTo(X(x),mm(p.y-1));ctx.stroke();ctx.fillText(String(x),X(x),mm(p.y+p.h+1.3))}
   for(let y=Math.ceil(e.y0/1e4)*1e4;y<e.y1;y+=1e4){ctx.beginPath();ctx.moveTo(mm(p.x),Y(y));ctx.lineTo(mm(p.x-1),Y(y));ctx.moveTo(mm(p.x+p.w),Y(y));ctx.lineTo(mm(p.x+p.w+1),Y(y));ctx.stroke();ctx.save();ctx.translate(mm(p.x-1.5),Y(y));ctx.rotate(-Math.PI/2);ctx.textBaseline='bottom';ctx.fillText(String(y),0,0);ctx.restore()}}
  if(S.el.labels&&G.panels.length>1){ctx.font=font(10,true);ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle='#000';ctx.fillText(`(${ABC[i]}) ${p.ep}`,mm(p.x+2),mm(p.y+1.8))}
  if(S.el.north&&i===Math.min(1,G.panels.length-1)){const s=Math.min(p.w,p.h)*0.08,cx=mm(p.x+p.w-s*1.2),cy=mm(p.y+s*2.3);ctx.fillStyle='#000';ctx.strokeStyle='#000';ctx.lineWidth=mm(0.2);
   ctx.beginPath();ctx.moveTo(cx,cy-mm(s*0.6));ctx.lineTo(cx-mm(s*0.32),cy+mm(s*0.5));ctx.lineTo(cx,cy+mm(s*0.25));ctx.closePath();ctx.fill();ctx.beginPath();ctx.moveTo(cx,cy-mm(s*0.6));ctx.lineTo(cx+mm(s*0.32),cy+mm(s*0.5));ctx.lineTo(cx,cy+mm(s*0.25));ctx.closePath();ctx.fillStyle='#fff';ctx.fill();ctx.stroke();
   ctx.fillStyle='#000';ctx.font=font(s*2.6,true);ctx.textAlign='center';ctx.textBaseline='bottom';ctx.fillText('N',cx,cy-mm(s*0.62))}
  if(S.el.scale&&i===G.panels.length-1){const km=[0,5,10,20],len=20000,wmm=len/(e.x1-e.x0)*p.w,bx=p.x+p.w-wmm-15,by=p.y+p.h-5,hh=1.1;
   for(let j=0;j<3;j++){const a=km[j]*1000/len*wmm,b=km[j+1]*1000/len*wmm;ctx.fillStyle=j%2?'#fff':'#000';ctx.fillRect(mm(bx+a),mm(by),mm(b-a),mm(hh));ctx.strokeStyle='#000';ctx.lineWidth=mm(0.15);ctx.strokeRect(mm(bx+a),mm(by),mm(b-a),mm(hh))}
   ctx.fillStyle='#000';ctx.font=font(6.5);ctx.textAlign='center';ctx.textBaseline='bottom';km.forEach(v=>ctx.fillText(String(v),mm(bx+v*1000/len*wmm),mm(by-0.5)));ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText('Kilometres',mm(bx+wmm+1.2),mm(by+hh/2))}}
 S.ann.filter(a=>a.px!==undefined).forEach(a=>drawAnn(ctx,a,mm(a.px),mm(a.py),mm));
 if(G.leg)legend(ctx,G.leg,l,mm,font);ctx.restore()}
function drawAnn(ctx,a,x,y,mm){const s=mm(a.size*0.3528);ctx.save();
 if(a.type==='text'){ctx.font=`${a.bold?'bold ':''}${s}px "Times New Roman",serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=s*0.22;ctx.strokeStyle='rgba(255,255,255,.92)';ctx.strokeText(a.text,x,y);ctx.fillStyle=a.color;ctx.fillText(a.text,x,y)}
 else{ctx.fillStyle=a.color;ctx.strokeStyle='#000';ctx.lineWidth=Math.max(1,s*0.08);const r=s/2;ctx.beginPath();
  if(a.sym==='circle')ctx.arc(x,y,r,0,7);else if(a.sym==='square')ctx.rect(x-r,y-r,2*r,2*r);else if(a.sym==='triangle'){ctx.moveTo(x,y-r);ctx.lineTo(x+r,y+r*0.8);ctx.lineTo(x-r,y+r*0.8);ctx.closePath()}
  else if(a.sym==='star'){for(let j=0;j<10;j++){const rr=j%2?r*0.45:r,t=-Math.PI/2+j*Math.PI/5;ctx.lineTo(x+rr*Math.cos(t),y+rr*Math.sin(t))}ctx.closePath()}
  else if(a.sym==='pin'){ctx.moveTo(x,y);ctx.bezierCurveTo(x-r*1.2,y-r*1.2,x-r,y-r*2.4,x,y-r*2.4);ctx.bezierCurveTo(x+r,y-r*2.4,x+r*1.2,y-r*1.2,x,y)}
  else if(a.sym==='well'){ctx.arc(x,y,r,0,7);ctx.fill();ctx.stroke();ctx.beginPath();ctx.fillStyle='#fff';ctx.arc(x,y,r*0.45,0,7)}
  ctx.fill();ctx.stroke()}ctx.restore()}
function legend(ctx,b,l,mm,font){let x=b.x+4,y=b.y+6;ctx.strokeStyle='#000';ctx.lineWidth=mm(0.3);ctx.strokeRect(mm(b.x),mm(b.y),mm(b.w),mm(b.h));ctx.fillStyle='#000';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font=`italic bold ${mm(13*0.3528)}px "Times New Roman",serif`;ctx.fillText('Legend',mm(b.x+b.w/2),mm(y+2));y+=11;ctx.textAlign='left';const row=(draw,t)=>{draw(x,y);ctx.fillStyle='#000';ctx.font=font(9.5);ctx.fillText(t,mm(x+11),mm(y+2.6));y+=8.5};
 const land=b.w<100;if(!land){x=b.x+6;y=b.y+14}
 if(S.el.aoi)row((x,y)=>{ctx.strokeStyle='#000';ctx.lineWidth=mm(0.4);ctx.strokeRect(mm(x),mm(y),mm(8),mm(5.2))},'Study area');
 if(S.el.streams)row((x,y)=>{ctx.strokeStyle='#1f5fbf';ctx.lineWidth=mm(0.5);ctx.beginPath();ctx.moveTo(mm(x),mm(y+2.6));ctx.lineTo(mm(x+8),mm(y+2.6));ctx.stroke()},'Streams');
 if(S.el.lineaments)row((x,y)=>{ctx.strokeStyle='#c00000';ctx.lineWidth=mm(0.5);ctx.beginPath();ctx.moveTo(mm(x),mm(y+2.6));ctx.lineTo(mm(x+8),mm(y+2.6));ctx.stroke()},'Lineaments');
 ctx.font=font(10.5,true);ctx.fillStyle='#000';y+=3;ctx.fillText(S.legT||'',mm(x),mm(y));y+=7;
 if(l.kind==='class'){l.classes.labels.forEach((t,i)=>{if(!land&&y>b.y+b.h-6){y=b.y+14;x+=55}row((x,y)=>{ctx.fillStyle=l.classes.colors[i];ctx.fillRect(mm(x),mm(y),mm(8),mm(5.2));ctx.strokeStyle='#555';ctx.lineWidth=mm(0.15);ctx.strokeRect(mm(x),mm(y),mm(8),mm(5.2))},S.legL[i]??t)})}
 else{const h=land?40:6,w=land?7:60,gx=ctx.createLinearGradient(mm(x),mm(land?y+h:y),mm(land?x:x+w),mm(y));l.colors.forEach((c,i)=>gx.addColorStop(i/(l.colors.length-1),c));ctx.fillStyle=gx;ctx.fillRect(mm(x),mm(y),mm(w),mm(h));ctx.strokeStyle='#555';ctx.lineWidth=mm(0.15);ctx.strokeRect(mm(x),mm(y),mm(w),mm(h));
  const f=v=>Number(v).toLocaleString(undefined,{maximumFractionDigits:l.fmt});ctx.font=font(9);ctx.fillStyle='#000';if(land){ctx.fillText('High : '+f(l.dmax),mm(x+w+3),mm(y+1.5));ctx.fillText('Low : '+f(l.dmin),mm(x+w+3),mm(y+h-1.5));y+=h+7}else{ctx.fillText(f(l.dmin),mm(x),mm(y+h+4));ctx.textAlign='right';ctx.fillText(f(l.dmax),mm(x+w),mm(y+h+4));ctx.textAlign='left';x+=w+12;y=b.y+14}}
 if(S.el.boreholes){y+=3;ctx.font=font(10.5,true);ctx.fillStyle='#000';ctx.fillText('Borehole yield',mm(x),mm(y));y+=7;YC.forEach(c=>row((x,y)=>{ctx.fillStyle=c[1];ctx.strokeStyle='#000';ctx.lineWidth=mm(0.15);ctx.beginPath();ctx.arc(mm(x+4),mm(y+2.6),mm(1.8),0,7);ctx.fill();ctx.stroke()},c[2]))}}
// ---------------- preview, interaction
function fit(){const G=geom(),st=$('stage'),k=Math.min((st.clientWidth-36)/G.W,(st.clientHeight-36)/G.H);view=Math.max(k,1);const cv=$('cv'),dpr=devicePixelRatio||1;cv.width=G.W*view*dpr;cv.height=G.H*view*dpr;cv.style.width=G.W*view+'px';cv.style.height=G.H*view+'px';draw();info()}
let pending=false;function draw(){if(pending)return;pending=true;requestAnimationFrame(async()=>{pending=false;const cv=$('cv'),ctx=cv.getContext('2d');await render(ctx,view*(devicePixelRatio||1))})}
function info(){const[W,H]=PAPER[S.paper];$('eInfo').textContent=`${S.paper.slice(0,2)} · ${Math.round(W/25.4*S.dpi)} × ${Math.round(H/25.4*S.dpi)} px at ${S.dpi} dpi`}
function toMM(ev){const r=$('cv').getBoundingClientRect();return[(ev.clientX-r.left)/view,(ev.clientY-r.top)/view]}
function toMap(px,py){const G=geom(),e=EXT();for(const p of G.panels)if(px>=p.x&&px<=p.x+p.w&&py>=p.y&&py<=p.y+p.h)return[e.x0+(px-p.x)/p.w*(e.x1-e.x0),e.y1-(py-p.y)/p.h*(e.y1-e.y0),p];return null}
function hit(px,py){const G=geom(),e=EXT();for(let i=S.ann.length-1;i>=0;i--){const a=S.ann[i],r=Math.max(3,a.size*0.3528);if(a.px!==undefined&&Math.hypot(a.px-px,a.py-py)<r)return a;
 for(const p of G.panels){const ax=p.x+(a.x-e.x0)/(e.x1-e.x0)*p.w,ay=p.y+(e.y1-a.y)/(e.y1-e.y0)*p.h;if(Math.hypot(ax-px,ay-py)<r)return a}}return null}
function down(ev){const[px,py]=toMM(ev);if(tool==='move'){drag=hit(px,py);return}const m=toMap(px,py);
 const a={type:tool,size:+$('eSize').value,color:$('eCol').value,sym:$('eSym').value,text:tool==='text'?'Label':undefined,bold:false};if(m){a.x=m[0];a.y=m[1]}else{a.px=px;a.py=py}
 S.ann.push(a);annList();draw();if(tool==='text')setTimeout(()=>{const ins=document.querySelectorAll('#eAnn input[type=text]');ins[ins.length-1]?.select()},30)}
function move(ev){if(!drag)return;const[px,py]=toMM(ev);if(drag.px!==undefined){drag.px=px;drag.py=py}else{const m=toMap(px,py);if(m){drag.x=m[0];drag.y=m[1]}}draw()}
function annList(){$('eAnn').innerHTML=S.ann.map((a,i)=>`<div>${a.type==='text'?`<input class="inp" type="text" data-i="${i}" value="${GW.esc(a.text)}"><label title="Bold"><input type="checkbox" data-b="${i}" ${a.bold?'checked':''}>B</label>`:`<span style="flex:1">${a.sym} symbol</span>`}<input type="color" data-c="${i}" value="${a.color}" style="width:30px;height:28px;border:0;padding:0"><input type="number" data-s="${i}" value="${a.size}" min="5" max="60" style="width:52px" class="inp"><button class="btn sm" data-d="${i}">✕</button></div>`).join('')||'<span style="color:var(--mut);font-size:13px">Pick a tool, then click on the page.</span>';
 document.querySelectorAll('#eAnn [data-i]').forEach(x=>x.oninput=()=>{S.ann[x.dataset.i].text=x.value;draw()});document.querySelectorAll('#eAnn [data-b]').forEach(x=>x.onchange=()=>{S.ann[x.dataset.b].bold=x.checked;draw()});
 document.querySelectorAll('#eAnn [data-c]').forEach(x=>x.oninput=()=>{S.ann[x.dataset.c].color=x.value;draw()});document.querySelectorAll('#eAnn [data-s]').forEach(x=>x.oninput=()=>{S.ann[x.dataset.s].size=+x.value;draw()});
 document.querySelectorAll('#eAnn [data-d]').forEach(x=>x.onclick=()=>{S.ann.splice(+x.dataset.d,1);annList();draw()})}
// ---------------- export with DPI metadata
function crc32(b){let c,t=crc32.t||(crc32.t=[...Array(256)].map((_,n)=>{c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;return c>>>0}));c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
async function withDpi(blob,dpi){const a=new Uint8Array(await blob.arrayBuffer()),ppm=Math.round(dpi/0.0254),ch=new Uint8Array(21),dv=new DataView(ch.buffer);dv.setUint32(0,9);ch.set([112,72,89,115],4);dv.setUint32(8,ppm);dv.setUint32(12,ppm);ch[16]=1;dv.setUint32(17,crc32(ch.subarray(4,17)));
 const out=new Uint8Array(a.length+21);out.set(a.subarray(0,33));out.set(ch,33);out.set(a.subarray(33),54);return new Blob([out],{type:'image/png'})}
async function exportPNG(){if(!GW.need('editor','High-resolution export from the map studio needs approved access.'))return;const[W,H]=PAPER[S.paper],k=S.dpi/25.4,cv=document.createElement('canvas');cv.width=Math.round(W*k);cv.height=Math.round(H*k);
 GW.toast(`Rendering ${cv.width} × ${cv.height} px…`);await render(cv.getContext('2d'),k);cv.toBlob(async b=>{const f=await withDpi(b,S.dpi),u=URL.createObjectURL(f),a=document.createElement('a');a.href=u;a.download=`${(S.title||'map').replace(/[^\w\-]+/g,'_')}_${S.dpi}dpi.png`;a.click();setTimeout(()=>URL.revokeObjectURL(u),4000);GW.api('/api/log',{json:{action:'map_export',detail:S.layer+' '+S.dpi}}).catch(()=>{})},'image/png')}
async function save(){if(!GW.need('editor','Saving maps needs approved access.'))return;try{await GW.api('/api/maps',{json:{title:S.title,config:S}});GW.toast('Saved');loadSaved()}catch(e){GW.toast('Could not save',1)}}
async function loadSaved(){if(!full)return;try{const d=await GW.api('/api/maps');window._saved=d.maps;$('eLoad').innerHTML='<option value="">Open a saved map…</option>'+d.maps.map((m,i)=>`<option value="${i}">${GW.esc(m.title)} · ${new Date(m.created*1000).toLocaleDateString()}</option>`).join('')}catch(e){}}
function openSaved(e){const m=window._saved?.[e.target.value];if(!m)return;Object.assign(S,JSON.parse(JSON.stringify(m.config)));if(S.el.boreholes&&!BH)loadBH();sync();fit()}
document.addEventListener('DOMContentLoaded',init)})();
