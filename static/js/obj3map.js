// Objective 3 WebGIS: 2035 prediction, change, hotspots, management zones, 2025↔2035 swipe
(()=>{const $=id=>document.getElementById(id);let CAT,L,map,ov,ovA,ovB,swipe=false,sx=0.5,cur='gwp_zones_2035';
const LAY=[['gwp_zones_2035','2035','Predicted zones 2035'],['mgmt_zones','2035','Management zones'],['change_1995_2035','1995–2035','Change 1995–2035'],['hotspots','1995–2035','Change hotspots'],['trend','1995–2025','Trend per decade']];
const url=(id,e)=>`/static/layers/${id}_${e.replace('–','-')}.webp`,ESRI='https://server.arcgisonline.com/ArcGIS/rest/services/';
async function init(){CAT=await (await fetch('/static/data/catalog.json')).json();L=Object.fromEntries(CAT.layers.map(l=>[l.id,l]));
 map=window.L.map('o3m',{zoomSnap:0.25,scrollWheelZoom:false}).fitBounds(CAT.bounds,{padding:[10,10]});map.attributionControl.setPrefix('');
 window.L.tileLayer(ESRI+'Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',{attribution:'Tiles © Esri',maxNativeZoom:16,maxZoom:19}).addTo(map);
 map.on('focus click',()=>map.scrollWheelZoom.enable());
 const aoi=await (await fetch('/static/data/aoi.geojson')).json();window.L.geoJSON(aoi,{style:{color:'#111',weight:2,fill:false},interactive:false}).addTo(map);
 $('o3Layers').innerHTML=LAY.map(([id,,t])=>`<button data-id="${id}" class="${id===cur?'on':''}">${t}</button>`).join('');
 document.querySelectorAll('#o3Layers button').forEach(b=>b.onclick=()=>{cur=b.dataset.id;document.querySelectorAll('#o3Layers button').forEach(x=>x.classList.toggle('on',x===b));if(swipe){$('o3Swipe').checked=false;setSwipe(false)}draw()});
 $('o3Swipe').onchange=e=>setSwipe(e.target.checked);map.on('click',pop);map.on('move zoom zoomend',clip);dragDiv();draw();setTimeout(()=>{map.invalidateSize();map.fitBounds(CAT.bounds,{padding:[10,10]})},200)}
function img(id,e){return window.L.imageOverlay(url(id,e),CAT.bounds,{opacity:.9,className:'pix'}).addTo(map)}
function draw(){[ov,ovA,ovB].forEach(o=>o&&map.removeLayer(o));ov=ovA=ovB=null;if(swipe){ovA=img('mlp_zones','2025');ovB=img('gwp_zones_2035','2035');ovB.on('load',clip);legend('gwp_zones_2035','Potential zones')}else{const l=LAY.find(x=>x[0]===cur);ov=img(l[0],l[1]);legend(l[0],l[2])}}
function setSwipe(on){swipe=on;$('o3Div').hidden=!on;draw()}
function clip(){if(!ovB||!ovB.getElement())return;const el=ovB.getElement(),W=map.getSize().x,lp=map.containerPointToLayerPoint([W*sx,0]),pos=window.L.DomUtil.getPosition(el);
 const scale=el.width?el.getBoundingClientRect().width/el.offsetWidth:1;el.style.clipPath=`inset(0 0 0 ${Math.max(0,(lp.x-pos.x))}px)`;$('o3Div').style.left=(sx*100)+'%'}
function dragDiv(){const d=$('o3Div'),box=$('o3m');let on=false;const mv=x=>{const r=box.getBoundingClientRect();sx=Math.min(.98,Math.max(.02,(x-r.left)/r.width));clip()};
 d.addEventListener('pointerdown',e=>{on=true;map.dragging.disable();d.setPointerCapture(e.pointerId)});d.addEventListener('pointermove',e=>{if(on)mv(e.clientX)});d.addEventListener('pointerup',()=>{on=false;map.dragging.enable()})}
function legend(id,t){const l=L[id];let h=`<b>${t}</b>`;if(l.kind==='class')h+=l.classes.labels.map((x,i)=>`<div><i style="background:${l.classes.colors[i]}"></i>${x}</div>`).join('');
 else h+=`<div style="height:10px;width:150px;border-radius:3px;margin:4px 0;background:linear-gradient(90deg,${l.colors.join(',')})"></div><div style="display:flex;justify-content:space-between;color:#666"><span>Decline</span><span>Gain</span></div>`;$('o3Leg').innerHTML=h}
async function pop(e){const p=window.L.popup().setLatLng(e.latlng).setContent('Loading…').openOn(map);
 try{const d=await GW.api(`/api/point?lon=${e.latlng.lng}&lat=${e.latlng.lat}`),V=d.values,g=(k,ep)=>V[k]&&V[k][ep],lab=v=>v?(v.label||v.value):'—';
  const ch=g('change_1995_2035','1995–2035');p.setContent(`<div class="o3pop"><b>Site ${d.lat.toFixed(4)}, ${d.lon.toFixed(4)}</b><table>
  <tr><td>Zone 2025</td><td>${lab(g('mlp_zones','2025'))}</td></tr><tr><td>Predicted 2035</td><td>${lab(g('gwp_zones_2035','2035'))}</td></tr>
  <tr><td>P(2035)</td><td>${lab(g('gwp_prob_2035','2035'))}</td></tr><tr><td>Change 1995–2035</td><td>${ch?(ch.value>0?'+':'')+ch.value:'—'}</td></tr>
  <tr><td>Hotspot</td><td>${lab(g('hotspots','1995–2035'))}</td></tr><tr><td>Management</td><td>${lab(g('mgmt_zones','2035'))}</td></tr></table>
  <a href="/explore#layer=gwp_zones_2035&ll=${d.lat},${d.lon}">Full site details ↗</a></div>`)}catch(x){p.setContent(GW.esc(x.message||'Outside the catchment'))}}
document.addEventListener('DOMContentLoaded',init)})();
