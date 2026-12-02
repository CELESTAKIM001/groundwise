// Point-of-interest PDF report (client side, jsPDF)
const POI=(()=>{
const img=src=>new Promise((res,rej)=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>res(i);i.onerror=rej;i.src=src});
let AOI=null;
async function aoi(){if(!AOI)AOI=(await (await fetch('/static/data/aoi.geojson')).json()).features[0].geometry.coordinates[0];return AOI}
async function snap(CAT,id,ep,lon,lat,km,size){
 const [[s,w],[n,e]]=CAT.bounds,I=await img(`/static/layers/${id}_${ep.replace('–','-')}.webp`),W=I.width,H=I.height,px=(e-w)/W;
 const half=km/111.32,x0=(lon-half-w)/px,x1=(lon+half-w)/px,y0=(n-(lat+half))/px,y1=(n-(lat-half))/px;
 const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');g.fillStyle='#f4f6f5';g.fillRect(0,0,size,size);g.imageSmoothingEnabled=false;
 g.drawImage(I,x0,y0,x1-x0,y1-y0,0,0,size,size);const T=(lo,la)=>[(lo-(lon-half))/(2*half)*size,((lat+half)-la)/(2*half)*size];
 g.strokeStyle='#111';g.lineWidth=2;g.beginPath();(await aoi()).forEach((p,i)=>{const[x,y]=T(p[0],p[1]);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();
 const[cx,cy]=T(lon,lat);g.fillStyle='#fff';g.strokeStyle='#111';g.lineWidth=2;g.beginPath();g.arc(cx,cy,size/40+3,0,7);g.fill();g.stroke();g.fillStyle='#0b4fa8';g.beginPath();g.arc(cx,cy,size/40-1,0,7);g.fill();
 g.strokeStyle='#999';g.lineWidth=1;g.strokeRect(0.5,0.5,size-1,size-1);return c.toDataURL('image/jpeg',0.9)}
async function locator(CAT,lon,lat){const [[s,w],[n,e]]=CAT.bounds,I=await img('/static/layers/dem_static.webp'),c=document.createElement('canvas');c.width=600;c.height=Math.round(600*I.height/I.width);const g=c.getContext('2d');
 g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(I,0,0,c.width,c.height);const T=(lo,la)=>[(lo-w)/(e-w)*c.width,(n-la)/(n-s)*c.height];
 g.strokeStyle='#111';g.lineWidth=2;g.beginPath();(await aoi()).forEach((p,i)=>{const[x,y]=T(p[0],p[1]);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();
 const[x,y]=T(lon,lat);g.fillStyle='#d7191c';g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();g.arc(x,y,9,0,7);g.fill();g.stroke();return c.toDataURL('image/jpeg',0.9)}
async function make(d,CAT,charts){
 GW.toast('Building report…');const {jsPDF}=window.jspdf,doc=new jsPDF({unit:'mm',format:'a4'}),Wp=210,G=[20,83,45],B=[11,79,168];
 const L=Object.fromEntries(CAT.layers.map(l=>[l.id,l])),V=d.values,v=(id,e)=>V[id]&&V[id][e];
 const logo=await img('/static/img/logo_256.png');const lc=document.createElement('canvas');lc.width=lc.height=256;lc.getContext('2d').drawImage(logo,0,0);const LOGO=lc.toDataURL('image/png');
 const head=(t)=>{doc.setFillColor(...G);doc.rect(0,0,Wp,16,'F');doc.addImage(LOGO,'PNG',8,2.5,11,11);doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('Groundwise AI',22,8.5);
  doc.setFont('helvetica','normal');doc.setFontSize(8);doc.text('Stony Athi River Sub-Catchment · Point of Interest Report',22,12.5);doc.setFontSize(10);doc.text(t,Wp-8,10,{align:'right'});doc.setTextColor(20)};
 const id=`POI ${d.lat.toFixed(4)}, ${d.lon.toFixed(4)}`;
 // page 1
 head('Location');doc.setFontSize(20);doc.setFont('helvetica','bold');doc.text('Point of Interest Report',14,30);doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(90);
 doc.text(`Generated ${new Date().toLocaleString()}${GW.me.user?' for '+GW.me.user.name+' ('+(GW.me.user.institution||'')+')':''}`,14,36);doc.setTextColor(20);
 doc.autoTable({startY:42,theme:'grid',styles:{fontSize:9.5},headStyles:{fillColor:G},head:[['Item','Value']],body:[['Latitude, longitude (WGS 84)',`${d.lat.toFixed(6)}°, ${d.lon.toFixed(6)}°`],['Arc 1960 / UTM zone 37S',`E ${d.utm_e.toLocaleString()} m, N ${d.utm_n.toLocaleString()} m`],
  ['Data cell','Nearest ≈180 m grid cell'],['MLP potential zone 2025',v('mlp_zones','2025')?.label||'—'],['MLP probability 2025',v('mlp_prob','2025')?.value??'—'],['Predicted zone 2035 (GTWR)',v('gwp_zones_2035','2035')?.label||'—'],
  ['Predicted probability 2035',v('gwp_prob_2035','2035')?.value??'—'],['Management zone 2035',v('mgmt_zones','2035')?.label||'—'],['Lithology',v('geology','static')?.label||'—']].concat(d.nearest_borehole?[['Nearest borehole',`${(d.nearest_borehole.distance_m/1000).toFixed(2)} km (${d.nearest_borehole.yield_m3h} m³/h)`],['Boreholes within 2 km',String(d.nearest_borehole.within_2km)]]:[])});
 let y=doc.lastAutoTable.finalY+6;doc.setFont('helvetica','bold');doc.text('Location in the sub-catchment',14,y);doc.text('Potential zones 2025 (12 km window)',112,y);
 doc.addImage(await locator(CAT,d.lon,d.lat),'JPEG',14,y+3,90,90*1534/2255);doc.addImage(await snap(CAT,'mlp_zones','2025',d.lon,d.lat,6,700),'JPEG',112,y+3,84,84);
 // page 2: trend
 doc.addPage();head('Potential');doc.setFont('helvetica','bold');doc.setFontSize(13);doc.text('Groundwater potential 1995–2035',14,26);
 if(charts[0])doc.addImage(charts[0].toBase64Image('image/png',1),'PNG',14,30,182,72);
 const eps=['1995','2005','2015','2025'];
 doc.autoTable({startY:108,theme:'grid',styles:{fontSize:9},headStyles:{fillColor:B},head:[['Layer',...eps,'2035']],body:[
  ['MLP probability',...eps.map(e=>v('mlp_prob',e)?.value??'—'),v('gwp_prob_2035','2035')?.value??'—'],['Potential zone',...eps.map(e=>v('mlp_zones',e)?.label||'—'),v('gwp_zones_2035','2035')?.label||'—'],
  ['GPI zone',...eps.map(e=>v('gpi_zones',e)?.label||'—'),''],['Land cover',...eps.map(e=>v('lulc',e)?.label||'—'),''],['Prediction SD',...eps.map(e=>v('mlp_sd',e)?.value??'—'),'']]});
 if(charts[1]){doc.setFont('helvetica','bold');doc.text('Climate and land surface (index, 1995 = 100)',14,doc.lastAutoTable.finalY+10);doc.addImage(charts[1].toBase64Image('image/png',1),'PNG',14,doc.lastAutoTable.finalY+13,182,80)}
 // page 3: map thumbnails
 doc.addPage();head('Maps');doc.setFont('helvetica','bold');doc.setFontSize(13);doc.text('Maps around the point (10 km windows)',14,26);
 const th=[['mlp_zones','1995'],['mlp_zones','2005'],['mlp_zones','2015'],['mlp_zones','2025'],['gwp_zones_2035','2035'],['mgmt_zones','2035'],['lulc','2025'],['geology','static'],['change_1995_2035','1995–2035']];
 for(let i=0;i<th.length;i++){const[k,e]=th[i],x=14+(i%3)*62,yy=32+Math.floor(i/3)*78;doc.addImage(await snap(CAT,k,e,d.lon,d.lat,5,520),'JPEG',x,yy,58,58);doc.setFontSize(8.5);doc.setFont('helvetica','bold');
  doc.text(`${L[k].label}${e!=='static'?' · '+e:''}`,x,yy+62,{maxWidth:58});const val=v(k,e);doc.setFont('helvetica','normal');doc.text(val?(val.label||String(val.value)):'—',x,yy+70)}
 // page 4: full values
 doc.addPage();head('Data');doc.setFont('helvetica','bold');doc.setFontSize(13);doc.text('All layer values at this point',14,26);
 const rows=[];for(const l of CAT.layers){if(!V[l.id])continue;for(const[e,val]of Object.entries(V[l.id]))rows.push([l.group,l.label,e==='static'?'—':e,val.label||String(val.value),l.unit||''])}
 doc.autoTable({startY:30,theme:'striped',styles:{fontSize:8.5},headStyles:{fillColor:G},head:[['Objective','Layer','Epoch','Value','Unit']],body:rows});
 // notes
 y=doc.lastAutoTable.finalY+8;if(y>250){doc.addPage();head('Notes');y=26}doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('Method notes',14,y);doc.setFont('helvetica','normal');doc.setFontSize(8.5);
 doc.text(['Potential: probability of productive groundwater (yield ≥ 1 m³/h) from an MLP ensemble, 1995–2025.','2035: GTWR forecast anchored on the 2025 MLP map. Zones: 20/40/60/80th percentile classes.',
  'Values are read from the nearest ≈180 m sample of 30 m rasters; confirm with field investigation before drilling.','Projection: Arc 1960 / UTM zone 37S (EPSG:21037). Source: Kimathi Joram, IGGReS, DeKUT.'],14,y+6,{maxWidth:182});
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(120);doc.text(`${id} · page ${i} of ${n}`,Wp/2,290,{align:'center'})}
 doc.save(`Groundwise_POI_${d.lat.toFixed(4)}_${d.lon.toFixed(4)}.pdf`);GW.api('/api/log',{json:{action:'poi_report',detail:id}}).catch(()=>{})}
return{make}})();
