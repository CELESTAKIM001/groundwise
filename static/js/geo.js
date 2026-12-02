// WGS 84 lon/lat -> Arc 1960 / UTM zone 37S (EPSG:21037)
const GEO=(()=>{const AC=6378249.145,FC=1/293.465,AW=6378137.0,FW=1/298.257223563,DX=-160,DY=-6,DZ=-302,K0=0.9996,L0=39*Math.PI/180,FE=500000,FN=10000000;
function molo(lat,lon,a,f,da,df,dx,dy,dz){const e2=f*(2-f),sl=Math.sin(lat),cl=Math.cos(lat),sn=Math.sin(lon),cn=Math.cos(lon),Rn=a/Math.sqrt(1-e2*sl*sl),Rm=a*(1-e2)/Math.pow(1-e2*sl*sl,1.5);
 const dlat=(-dx*sl*cn-dy*sl*sn+dz*cl+da*(Rn*e2*sl*cl)/a+df*(Rm*a/(a*(1-f))+Rn*(1-f))*sl*cl)/Rm;return[lat+dlat,lon+(-dx*sn+dy*cn)/(Rn*cl)]}
function toUTM(lon,lat){const[la,lo]=molo(lat*Math.PI/180,lon*Math.PI/180,AW,FW,AC-AW,FC-FW,-DX,-DY,-DZ),a=AC,f=FC,e2=f*(2-f),ep2=e2/(1-e2),N=a/Math.sqrt(1-e2*Math.sin(la)**2),T=Math.tan(la)**2,C=ep2*Math.cos(la)**2,A=(lo-L0)*Math.cos(la);
 const M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*la-(3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*la)+(15*e2**2/256+45*e2**3/1024)*Math.sin(4*la)-(35*e2**3/3072)*Math.sin(6*la));
 return[FE+K0*N*(A+(1-T+C)*A**3/6+(5-18*T+T*T+72*C-58*ep2)*A**5/120),FN+K0*(M+N*Math.tan(la)*(A*A/2+(5-T+9*C+4*C*C)*A**4/24+(61-58*T+T*T+600*C-330*ep2)*A**6/720))]}
// inverse by Newton iteration (small area: good to < 0.01 m)
function toLonLat(x,y){let lon=37,lat=-1.6;for(let i=0;i<8;i++){const[x0,y0]=toUTM(lon,lat),[x1]=toUTM(lon+1e-4,lat),[,y1]=toUTM(lon,lat+1e-4);lon+=(x-x0)/((x1-x0)/1e-4);lat+=(y-y0)/((y1-y0)/1e-4)}return[lon,lat]}
return{toUTM,toLonLat}})();
