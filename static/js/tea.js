const TEA=(()=>{const $=id=>document.getElementById(id);let poll=null;
function show(k){['teaForm','teaWait','teaDone','teaFail'].forEach(x=>$(x).hidden=x!==k)}
function open(){reset();$('teaModal').classList.add('on');setTimeout(()=>$('teaPhone').focus(),50)}
function close(){clearInterval(poll);$('teaModal').classList.remove('on')}
function reset(){clearInterval(poll);show('teaForm');$('teaErr').textContent='';$('teaBtn').disabled=false}
document.addEventListener('DOMContentLoaded',()=>{
 document.querySelectorAll('.amts button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.amts button').forEach(x=>x.classList.toggle('on',x===b));$('teaAmt').value=b.dataset.a});
 $('teaAmt').oninput=()=>document.querySelectorAll('.amts button').forEach(x=>x.classList.toggle('on',x.dataset.a===$('teaAmt').value));
 $('teaModal').addEventListener('click',e=>{if(e.target.id==='teaModal')close()});
 $('teaBtn').onclick=async()=>{$('teaErr').textContent='';$('teaBtn').disabled=true;const amt=+$('teaAmt').value;
  try{const r=await GW.api('/api/pay/tea',{json:{amount:amt,phone:$('teaPhone').value,name:$('teaName').value,message:$('teaMsg').value}});
   $('teaWaitAmt').textContent='KSh '+amt.toLocaleString();show('teaWait');let n=0;
   poll=setInterval(async()=>{n++;try{const s=await GW.api('/api/pay/status/'+r.id);
    if(s.status==='paid'){clearInterval(poll);$('teaDoneTxt').textContent=`KSh ${s.amount.toLocaleString()} received${s.receipt?' · receipt '+s.receipt:''}. Thank you for supporting Groundwise.`;show('teaDone')}
    else if(s.status!=='pending'){clearInterval(poll);$('teaFailT').textContent=s.status==='cancelled'?'Cancelled':'Not completed';$('teaFailTxt').textContent=s.result||'The payment was not completed.';show('teaFail')}
    else if(n>30){clearInterval(poll);$('teaFailT').textContent='Still waiting';$('teaFailTxt').textContent='No confirmation yet. If you entered your PIN, the payment will still go through.';show('teaFail')}}catch(e){}},3000)}
  catch(e){$('teaErr').textContent=e.message||'Could not send the prompt.';$('teaBtn').disabled=false}}});
return{open,close,reset}})();
