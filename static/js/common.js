const GW={
 me:window.GW_ME||{scopes:[]},
 can(s){return this.me.scopes.includes(s)},
 async api(url,opt={}){const o=Object.assign({headers:{}},opt);o.headers['X-Requested-With']='fetch';if(o.json!==undefined){o.method=o.method||'POST';o.headers['Content-Type']='application/json';o.body=JSON.stringify(o.json);delete o.json}
  let r;try{r=await fetch(url,o)}catch(e){const err={message:'No connection. Check your internet and try again.',_status:0};GW.toast(err.message,1);throw err}
  let d={};try{d=await r.json()}catch(e){}
  if(!r.ok){d._status=r.status;d.message=d.message||({404:'Not found.',413:'File too large.',429:'Too many requests. Please wait a moment.'}[r.status])||(r.status>=500?'Something went wrong on the server. Please try again.':'Request failed.');
   if(r.status===403&&d.error==='access_required')GW.lock();else if(r.status>=500||r.status===429||r.status===0)GW.toast(d.message,1);throw d}return d},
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

// Never leave the page silently broken: surface unexpected errors as a gentle message
window.addEventListener('unhandledrejection',e=>{const m=e.reason&&e.reason.message;if(!(e.reason&&e.reason._status))GW.toast(m||'Something went wrong. Please try again.',1);e.preventDefault()});
window.addEventListener('error',e=>{if(e.target&&e.target.tagName==='IMG')return;if(e.message&&!/Script error|ResizeObserver/.test(e.message))GW.toast('Something on this page did not load. Refresh to try again.',1)});
