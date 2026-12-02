const EX=(()=>{
let CAT,L,cur,ep,overlay,maps=[],cmpOverlays=[],mk,playT=null,vec={},last=null;
// Basemaps that need no API key
const ESRI='https://server.arcgisonline.com/ArcGIS/rest/services/';
const BASES={light:[ESRI+'Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}','Tiles © Esri — Esri, HERE, Garmin, © OpenStreetMap',16],
 sat:[ESRI+'World_Imagery/MapServer/tile/{z}/{y}/{x}','Tiles © Esri — Maxar, Earthstar Geographics',18],
 osm:['https://tile.openstreetmap.org/{z}/{x}/{y}.png','© OpenStreetMap contributors',19],
 topo:[ESRI+'World_Topo_Map/MapServer/tile/{z}/{y}/{x}','Tiles © Esri — Esri, HERE, Garmin, USGS',18]};
const YC={dry:['#d7191c','Dry'],lt1:['#fdae61','< 1 m³/h'],'1to3':['#a6d96a','1–3 m³/h'],'3to6':['#1a9641','3–6 m³/h'],gt6:['#00441b','> 6 m³/h']};
const $=id=>document.getElementById(id);
const url=(id,e)=>`/static/layers/${id}_${e.replace('–','-')}.webp`;
function ramp(c){return `linear-gradient(90deg,${c.join(',')})`}
function swatch(l){return l.kind==='class'?`linear-gradient(90deg,${l.classes.colors.join(',')})`:ramp(l.colors)}
function fmtv(l,v){return l.kind==='class'?v:Number(v).toLocaleString(undefined,{maximumFractionDigits:l.fmt})}
async function init(){
 CAT=await (await fetch('/static/data/catalog.json')).json();L=Object.fromEntries(CAT.layers.map(l=>[l.id,l]));
 const m=mkMap('map');maps=[m];
 buildList();const h=new URLSearchParams(location.hash.slice(1));select(h.get('layer')||'mlp_zones',h.get('ep'));
 if(h.get('ll')){const[a,b]=h.get('ll').split(',').map(Number);m.setView([a,b],12);query(b,a)}
 $('opacity').oninput=()=>{const o=$('opacity').value/100;overlay&&overlay.setOpacity(o);cmpOverlays.forEach(x=>x.setOpacity(o))};
 $('basemap').onchange=()=>[maps[0],...cmpMaps].forEach(setBase);
 $('q').oninput=buildList;$('playBtn').onclick=play;$('cmpBtn').onclick=toggleCmp;
 ['oAOI','oStr','oLin','oBH'].forEach(k=>{if($(k))$(k).onchange=()=>overlays(maps[0])});overlays(maps[0]);
 $('goto').onsubmit=e=>{e.preventDefault();goTo($('gotoIn').value)};
 setTimeout(()=>$('hint').style.opacity=0,5000);
}
function mkMap(el,opt={}){const m=L_.map(el,Object.assign({zoomControl:true,attributionControl:true,preferCanvas:true,zoomSnap:0.25},opt)).fitBounds(CAT.bounds,{padding:[20,20]});
 setTimeout(()=>{m.invalidateSize();if(!last)m.fitBounds(CAT.bounds,{padding:[20,20]})},250);
 m.attributionControl.setPrefix('');setBase(m);
 m.on('mousemove',e=>{const[x,y]=GEO.toUTM(e.latlng.lng,e.latlng.lat);$('coord').innerHTML=`${e.latlng.lat.toFixed(5)}°, ${e.latlng.lng.toFixed(5)}° · E ${Math.round(x).toLocaleString()} N ${Math.round(y).toLocaleString()} (UTM 37S)`});
 m.on('click',e=>query(e.latlng.lng,e.latlng.lat));return m}
const L_=window.L;let cmpMaps=[];
function setBase(m){if(m._base)m.removeLayer(m._base);const b=BASES[$('basemap').value];m._base=L_.tileLayer(b[0],{attribution:b[1],maxZoom:19,maxNativeZoom:b[2],crossOrigin:true}).addTo(m);m._base.bringToBack()}
function buildList(){const q=$('q').value.toLowerCase();const groups={};CAT.layers.filter(l=>l.label.toLowerCase().includes(q)).forEach(l=>(groups[l.group]=groups[l.group]||[]).push(l));
 $('layerList').innerHTML=Object.entries(groups).map(([g,ls])=>`<div class="grp"><b>${g}</b>${ls.map(l=>`<div class="li ${cur&&cur.id===l.id?'on':''}" data-id="${l.id}"><span class="sw" style="background:${swatch(l)}"></span>${GW.esc(l.label)}<small>${l.epochs.length>1?l.epochs.length+' epochs':l.epochs[0]==='static'?'':l.epochs[0]}</small></div>`).join('')}</div>`).join('');
 document.querySelectorAll('.li').forEach(d=>d.onclick=()=>{select(d.dataset.id);if(innerWidth<900)toggleSide()})}
function select(id,e){cur=L[id]||L.mlp_zones;ep=(e&&cur.epochs.includes(e))?e:cur.epochs[cur.epochs.length-1];
 $('lyrTitle').textContent=cur.label;$('lyrGroup').textContent=cur.group;$('lyrGroup').className='chip'+(cur.group.endsWith('2')?' b':cur.group.endsWith('3')?' w':'');
 $('eps').innerHTML=cur.epochs.length>1?cur.epochs.map(x=>`<button class="${x===ep?'on':''}" data-e="${x}">${x}</button>`).join(''):`<span class="chip gray">${cur.epochs[0]==='static'?'Static':cur.epochs[0]}</span>`;
 document.querySelectorAll('#eps button').forEach(b=>b.onclick=()=>{stop();setEp(b.dataset.e)});
 $('playBtn').style.display=$('cmpBtn').style.display=cur.epochs.length>1?'':'none';if(cur.epochs.length<2&&!$('cmp').hidden)toggleCmp();
 draw();legend();buildList();if(!$('cmp').hidden)drawCmp();if(last)query(last[0],last[1],true)}
function setEp(e){ep=e;document.querySelectorAll('#eps button').forEach(b=>b.classList.toggle('on',b.dataset.e===e));draw();hash()}
const pre={};function preload(){cur.epochs.forEach(e=>{const u=url(cur.id,e);if(!pre[u]){pre[u]=new Image();pre[u].src=u}})}
function draw(){const o=$('opacity').value/100,n=L_.imageOverlay(url(cur.id,ep),CAT.bounds,{opacity:o,interactive:false,className:'pix'}).addTo(maps[0]);
 $('busy').hidden=false;const old=overlay;overlay=n;n.on('load',()=>{old&&maps[0].removeLayer(old);$('busy').hidden=true;setTimeout(preload,300)});n.on('error',()=>{$('busy').hidden=true});setTimeout(()=>{old&&maps[0].hasLayer(old)&&maps[0].removeLayer(old)},1500);raiseVec(maps[0]);hash()}
function hash(){const c=maps[0].getCenter();history.replaceState(null,'',`#layer=${cur.id}&ep=${encodeURIComponent(ep)}`+(last?`&ll=${last[1].toFixed(5)},${last[0].toFixed(5)}`:''))}
function legend(){const l=cur;let h=`<b>${GW.esc(l.label)}${l.unit?' ('+GW.esc(l.unit)+')':''}</b>`;
 if(l.kind==='class')h+=l.classes.labels.map((t,i)=>`<div class="row"><i style="background:${l.classes.colors[i]}"></i>${GW.esc(t)}</div>`).join('');
 else h+=`<div class="ramp" style="background:${ramp(l.colors)}"></div><div class="rl"><span>${fmtv(l,l.vmin)}</span><span>${fmtv(l,l.vmax)}</span></div><div class="rl"><span>min ${fmtv(l,l.dmin)}</span><span>max ${fmtv(l,l.dmax)}</span></div>`;
 $('legend').innerHTML=h}
function play(){if(playT){stop();return}$('playBtn').textContent='❚❚';let i=cur.epochs.indexOf(ep);playT=setInterval(()=>{i=(i+1)%cur.epochs.length;setEp(cur.epochs[i])},1400)}
function stop(){clearInterval(playT);playT=null;$('playBtn').textContent='▶'}
function toggleCmp(){const on=$('cmp').hidden;$('cmp').hidden=!on;$('map').hidden=on;$('cmpBtn').classList.toggle('pri',on);
 if(on){if(!cmpMaps.length){cmpMaps=[0,1,2,3].map(i=>{const m=mkMap('m'+i,{zoomControl:i===0});const d=document.createElement('div');d.className='elab';d.id='el'+i;$('m'+i).appendChild(d);return m});sync()}
  setTimeout(()=>{cmpMaps.forEach(m=>{m.invalidateSize();m.setView(maps[0].getCenter(),maps[0].getZoom())});drawCmp()},50)}
 else{setTimeout(()=>maps[0].invalidateSize(),50)}}
function sync(){let busy=false;cmpMaps.forEach(a=>a.on('move',()=>{if(busy)return;busy=true;cmpMaps.forEach(b=>{if(b!==a)b.setView(a.getCenter(),a.getZoom(),{animate:false})});busy=false}))}
function drawCmp(){cmpOverlays.forEach((o,i)=>cmpMaps[i].removeLayer(o));const eps=cur.epochs.slice(-4);
 cmpOverlays=eps.map((e,i)=>{$('el'+i).textContent=e;overlays(cmpMaps[i]);return L_.imageOverlay(url(cur.id,e),CAT.bounds,{opacity:$('opacity').value/100}).addTo(cmpMaps[i])});cmpMaps.forEach(raiseVec)}
async function loadBH(){if(!vec.bh)vec.bh=await GW.api('/api/bh-layer');return vec.bh}
async function loadVec(k,f){if(!vec[k])vec[k]=await (await fetch('/static/data/'+f)).json();return vec[k]}
async function overlays(m){m._vec=m._vec||{};const want={aoi:$('oAOI').checked,str:$('oStr').checked,lin:$('oLin').checked,bh:!!($('oBH')&&$('oBH').checked)};
 const mk={aoi:async()=>L_.geoJSON(await loadVec('aoi','aoi.geojson'),{style:{color:'#111',weight:2,fill:false},interactive:false}),
  str:async()=>L_.geoJSON(await loadVec('str','streams.geojson'),{style:{color:'#1f5fbf',weight:1},interactive:false}),
  lin:async()=>L_.geoJSON(await loadVec('lin','lineaments.geojson'),{style:{color:'#c00000',weight:1.2},interactive:false}),
  bh:async()=>L_.geoJSON(await loadBH(),{pointToLayer:(f,ll)=>L_.circleMarker(ll,{radius:5,color:'#111',weight:.8,fillColor:YC[f.properties.c][0],fillOpacity:1}),
   onEachFeature:(f,l)=>l.bindPopup(`<div class="bh-pop"><b>Borehole</b><br>Yield: ${YC[f.properties.c][1]}<br>Epoch: ${f.properties.e}</div>`)})};
 for(const k in want){if(want[k]&&!m._vec[k]){m._vec[k]=await mk[k]();m._vec[k].addTo(m)}else if(!want[k]&&m._vec[k]){m.removeLayer(m._vec[k]);delete m._vec[k]}}raiseVec(m)}
function raiseVec(m){m._vec&&Object.values(m._vec).forEach(v=>v.bringToFront&&v.bringToFront())}
function goTo(s){const n=s.replace(/[,;]/g,' ').trim().split(/\s+/).map(Number);if(n.length<2||n.some(isNaN))return GW.toast('Enter "lat, lon" or "E N"',1);
 let lon,lat;if(Math.abs(n[0])>1000){[lon,lat]=GEO.toLonLat(n[0],n[1])}else{lat=n[0];lon=n[1];if(lat>0&&lon<0){[lat,lon]=[lon,lat]}}maps[0].setView([lat,lon],13);query(lon,lat)}
async function query(lon,lat,silent){last=[lon,lat];if(mk)maps[0].removeLayer(mk);mk=L_.marker([lat,lon]).addTo(maps[0]);
 if(!silent){$('drawer').classList.add('on');$('drBody').innerHTML='<div class="empty">Loading…</div>';setTimeout(()=>maps[0].invalidateSize(),220)}
 try{const d=await GW.api(`/api/point?lon=${lon}&lat=${lat}`);render(d);hash()}catch(e){$('drBody').innerHTML=`<div class="empty">${GW.esc(e.message||'No data here')}</div>`}}
function badge(t,v){return `<div class="badge">${t}<b>${v?`<i style="background:${v.color}"></i>${v.label}`:'—'}</b></div>`}
let charts=[];
function render(d){charts.forEach(c=>c.destroy());charts=[];const V=d.values;const g=(id,e)=>V[id]&&V[id][e];
 let h=`<div class="kv"><span>Lat, lon</span><b>${d.lat.toFixed(5)}°, ${d.lon.toFixed(5)}°</b><span>UTM 37S</span><b>E ${d.utm_e.toLocaleString()} · N ${d.utm_n.toLocaleString()}</b><span>Grid cell</span><b>≈180 m (nearest)</b></div>`;
 h+=`<div class="badges">${badge('MLP zone 2025',g('mlp_zones','2025'))}${badge('Predicted 2035',g('gwp_zones_2035','2035'))}${badge('Management',g('mgmt_zones','2035'))}</div>`;
 if(d.active_model)h+=`<div class="chip b" style="margin-bottom:6px">Active tuned model: P = ${d.active_model.probability}</div>`;
 h+=`<div class="sec">Groundwater potential trend</div><canvas id="cTrend" height="150"></canvas>`;
 if(V.lulc)h+=`<div class="sec">Land cover</div><div class="strip">${['1995','2005','2015','2025'].map(e=>{const v=g('lulc',e);return v?`<div style="background:${v.color}cc"><b>${e}</b><br>${v.label}</div>`:''}).join('')}</div>`;
 if(d.full)h+=`<div class="sec">Climate and land surface</div><canvas id="cFac" height="190"></canvas>`;
 h+=`<details class="allv"><summary>All values</summary><table class="vt"><thead><tr><th>Layer</th><th>Value</th></tr></thead><tbody>`;
 for(const l of CAT.layers){if(!V[l.id])continue;const eps=Object.keys(V[l.id]);
  const val=eps.map(e=>{const v=V[l.id][e];return (eps.length>1||e!=='static'?`<span style="color:var(--mut)">${e}:</span> `:'')+(v.label?`<i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${v.color}"></i> ${v.label}`:fmtv(l,v.value)+(l.unit&&l.unit!=='probability'?' '+l.unit:''))}).join('<br>');
  h+=`<tr><td>${GW.esc(l.label)}</td><td>${val}</td></tr>`}
 h+='</tbody></table></details>';
 const nb=d.nearest_borehole;if(nb)h+=`<div class="sec">Boreholes</div><div class="kv"><span>Nearest</span><b>${(nb.distance_m/1000).toFixed(2)} km · ${nb.yield_m3h} m³/h · ${GW.esc(nb.source)}</b><span>Within 2 km</span><b>${nb.within_2km}</b></div>`;
 if(!d.full)h+=`<p class="lock" style="margin-top:12px">🔒 ${d.hidden} more factor layers, charts and reports with approved access.</p>`;
 h+=`<div class="acts"><button class="btn pri sm" id="pdfBtn">📄 PDF report</button><a class="btn sm" href="/editor#layer=${cur.id}&ep=${encodeURIComponent(ep)}&pt=${d.utm_e},${d.utm_n}">Open in Map studio</a><button class="btn sm" id="cpBtn">Copy link</button></div>`;
 $('drBody').innerHTML=h;
 const tr=[['1995','mlp_prob'],['2005','mlp_prob'],['2015','mlp_prob'],['2025','mlp_prob'],['2035','gwp_prob_2035']].map(([e,k])=>g(k,e)?g(k,e).value:null);
 charts.push(new Chart($('cTrend'),{type:'line',data:{labels:['1995','2005','2015','2025','2035'],datasets:[{label:'P(productive)',data:tr,borderColor:'#0b4fa8',backgroundColor:'rgba(11,79,168,.12)',fill:true,tension:.3,pointRadius:4,segment:{borderDash:c=>c.p1DataIndex===4?[5,4]:undefined}}]},
  options:{plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>(c.dataIndex===4?'GTWR forecast: ':'MLP: ')+c.parsed.y}}},scales:{y:{min:0,max:1,title:{display:true,text:'Probability'}}}}}));
 if(d.full){const F=[['rain','Rainfall (mm)','#2171b5'],['temp','Air temp (°C)','#f03b20'],['ndvi','NDVI','#1a9850'],['lst','LST (°C)','#a50026']];
  charts.push(new Chart($('cFac'),{type:'line',data:{labels:['1995','2005','2015','2025'],datasets:F.filter(f=>V[f[0]]).map(([k,lab,c])=>{const vals=['1995','2005','2015','2025'].map(e=>g(k,e)?g(k,e).value:null),b=vals.find(v=>v!==null);
   return{label:lab,data:vals.map(v=>v===null?null:+(100*v/b).toFixed(1)),raw:vals,borderColor:c,backgroundColor:c,tension:.3,pointRadius:3}})},
   options:{plugins:{legend:{labels:{boxWidth:10,font:{size:11}}},tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${c.dataset.raw[c.dataIndex]}`}}},scales:{y:{title:{display:true,text:'Index (1995 = 100)'}}}}}))}
 $('pdfBtn').onclick=async()=>{if(!GW.need('poi','Point-of-interest PDF reports need approved access.'))return;await libs();POI.make(d,CAT,charts)};
 $('cpBtn').onclick=()=>{navigator.clipboard.writeText(location.href);GW.toast('Link copied')}}
function js(src){return new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s)})}
let _libs=null;function libs(){if(!_libs){GW.toast('Preparing report…');_libs=js('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js').then(()=>js('https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'))}return _libs}
function closeDrawer(){$('drawer').classList.remove('on');setTimeout(()=>maps[0].invalidateSize(),220)}
function toggleSide(){$('side').classList.toggle('open')}
document.addEventListener('DOMContentLoaded',init);
return{closeDrawer,toggleSide}})();
