const GW={
 me:window.GW_ME||{scopes:[]},
 can(s){return this.me.scopes.includes(s)},
 async api(url,opt={}){const o=Object.assign({headers:{}},opt);o.headers['X-Requested-With']='fetch';if(o.json!==undefined){o.method=o.method||'POST';o.headers['Content-Type']='application/json';o.body=JSON.stringify(o.json);delete o.json}
  const r=await fetch(url,o);let d={};try{d=await r.json()}catch(e){}if(!r.ok){d._status=r.status;if(r.status===403&&d.error==='access_required')GW.lock();throw d}return d},
 toast(m,err){const t=document.createElement('div');t.className='toast'+(err?' err':'');t.textContent=m;document.getElementById('toasts').appendChild(t);setTimeout(()=>t.remove(),4200)},
 lock(msg){if(msg)document.getElementById('lockMsg').textContent=msg;document.getElementById('lockModal').classList.add('on')},
 closeLock(){document.getElementById('lockModal').classList.remove('on')},
 need(scope,msg){if(this.can(scope))return true;this.lock(msg);return false},
 async logout(){await GW.api('/api/logout',{json:{}});location.href='/'},
 download(url,scope){if(!GW.need(scope))return;const a=document.createElement('a');a.href=url;a.download='';document.body.appendChild(a);a.click();a.remove()},
 esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))},
 lightbox(src,title,dl,scope){let lb=document.getElementById('lb');if(!lb){lb=document.createElement('div');lb.id='lb';lb.className='lb';lb.innerHTML='<div class="top"><b id="lbT"></b><div style="display:flex;gap:8px"><button class="btn sm" id="lbD">Download PNG</button><button class="btn sm" onclick="document.getElementById(\'lb\').classList.remove(\'on\')">Close ✕</button></div></div><div class="stage"><img id="lbI" alt=""></div>';document.body.appendChild(lb);lb.addEventListener('click',e=>{if(e.target.classList.contains('stage'))lb.classList.remove('on')})}
  document.getElementById('lbI').src=src;document.getElementById('lbT').textContent=title;const b=document.getElementById('lbD');b.style.display=dl?'':'none';b.onclick=()=>GW.download(dl,scope);lb.classList.add('on')},
 table(cols,rows){return '<table class="t"><thead><tr>'+cols.map(c=>'<th>'+GW.esc(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+GW.esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.getElementById('lb')?.classList.remove('on');GW.closeLock()}});
if(!GW.me.user){const g=document.getElementById('guestchip');if(g&&!GW.me.scopes.length)g.style.display=''}
