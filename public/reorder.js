// Pointer capture supports both mouse and touch. DOM order changes only after saving.
export function enableReordering(list,{isBusy,onMove,announce}){
 let drag=null,frame=0;
 const rows=()=>[...list.querySelectorAll('.page-row')];
 const clearMarker=()=>rows().forEach(r=>r.classList.remove('drop-before','drop-after'));
 const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function follow(){if(!drag)return;drag.row.style.transform=`translate(${drag.x-drag.startX}px, ${drag.y-drag.startY+list.scrollTop-drag.scrollY}px) scale(1.025)`;}
 function locate(){
  clearMarker();if(!drag)return;
  const others=rows().filter(r=>r.dataset.id!==drag.id);
  const next=others.find(r=>drag.y<r.getBoundingClientRect().top+r.offsetHeight/2);
  drag.before=next?.dataset.id||null;
  const original=rows().map(r=>r.dataset.id),proposed=original.filter(id=>id!==drag.id);
  proposed.splice(next?proposed.indexOf(next.dataset.id):proposed.length,0,drag.id);
  drag.ids=proposed;drag.changed=proposed.join()!==original.join();
  if(drag.changed){if(next)next.classList.add('drop-before');else others.at(-1)?.classList.add('drop-after');}
 }
 function scroll(time){if(!drag)return;const dt=Math.min(32,time-(drag.lastTime||time));drag.lastTime=time;const y=drag.y;const rect=list.getBoundingClientRect();const speed=y<rect.top+45?-Math.min(700,(rect.top+45-y)*10):y>rect.bottom-45?Math.min(700,(y-rect.bottom+45)*10):0;if(speed)list.scrollBy(0,speed*dt/1000);follow();locate();frame=requestAnimationFrame(scroll);}
 async function finish(cancel=false){if(!drag)return;const state=drag;const released=state.row.getBoundingClientRect();drag=null;cancelAnimationFrame(frame);clearMarker();document.documentElement.classList.remove('sorting-pages');if(state.handle.hasPointerCapture(state.pointer))state.handle.releasePointerCapture(state.pointer);try{if(cancel)announce('已取消排序');else if(state.changed)await onMove(state.ids,state.id);}finally{state.row.style.transform='';state.row.classList.remove('dragging');const landed=rows().find(r=>r.dataset.id===state.id);if(landed&&!drag&&!reducedMotion()){const rect=landed.getBoundingClientRect();landed.animate([{transform:`translate(${released.left-rect.left}px,${released.top-rect.top}px) scale(1.025)`,boxShadow:'0 16px 36px #183c3638'},{transform:'translate(0,0) scale(1)',boxShadow:'0 0 0 transparent'}],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'});}}}
 list.addEventListener('pointerdown',e=>{const handle=e.target.closest('.drag-handle');if(!handle||isBusy()||drag||e.button!==0||!e.isPrimary)return;const row=handle.closest('.page-row');if(rows().length<2)return;e.preventDefault();row.getAnimations().forEach(a=>a.finish());handle.focus({preventScroll:true});drag={id:row.dataset.id,row,handle,pointer:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,scrollY:list.scrollTop};handle.setPointerCapture(e.pointerId);row.classList.add('dragging');document.documentElement.classList.add('sorting-pages');follow();locate();frame=requestAnimationFrame(scroll);});
 list.addEventListener('pointermove',e=>{if(drag&&e.pointerId===drag.pointer){drag.x=e.clientX;drag.y=e.clientY;follow();locate();}});
 list.addEventListener('pointerup',e=>{if(drag&&e.pointerId===drag.pointer)finish();});
 list.addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pointer)finish(true);});
 list.addEventListener('lostpointercapture',e=>{if(drag&&e.pointerId===drag.pointer)finish(true);});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();finish(true);}});
 list.addEventListener('keydown',e=>{const handle=e.target.closest('.drag-handle');if(!handle||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key)||isBusy()||drag)return;e.preventDefault();const id=handle.closest('.page-row').dataset.id;const ids=rows().map(r=>r.dataset.id),i=ids.indexOf(id),j=i+(e.key==='ArrowUp'?-1:1);if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];onMove(ids,id);});
}
