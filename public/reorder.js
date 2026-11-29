// Pointer capture supports both mouse and touch. DOM order changes only after saving.
export function enableReordering(list,{isBusy,onMove,announce}){
 let drag=null,frame=0;
 const rows=()=>[...list.querySelectorAll('.page-row')];
 const clearMarker=()=>rows().forEach(r=>r.classList.remove('drop-before','drop-after'));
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
 function scroll(time){if(!drag)return;const dt=Math.min(32,time-(drag.lastTime||time));drag.lastTime=time;const y=drag.y;const speed=y<60?-Math.min(700,(60-y)*10):y>innerHeight-60?Math.min(700,(y-innerHeight+60)*10):0;if(speed)window.scrollBy(0,speed*dt/1000);locate();frame=requestAnimationFrame(scroll);}
 function finish(cancel=false){if(!drag)return;const state=drag;drag=null;cancelAnimationFrame(frame);clearMarker();state.row.classList.remove('dragging');document.documentElement.classList.remove('sorting-pages');if(state.handle.hasPointerCapture(state.pointer))state.handle.releasePointerCapture(state.pointer);if(cancel)announce('已取消排序');else if(state.changed)onMove(state.ids,state.id);}
 list.addEventListener('pointerdown',e=>{const handle=e.target.closest('.drag-handle');if(!handle||isBusy()||drag||e.button!==0||!e.isPrimary)return;const row=handle.closest('.page-row');if(rows().length<2)return;e.preventDefault();handle.focus();drag={id:row.dataset.id,row,handle,pointer:e.pointerId,y:e.clientY};handle.setPointerCapture(e.pointerId);row.classList.add('dragging');document.documentElement.classList.add('sorting-pages');locate();frame=requestAnimationFrame(scroll);});
 list.addEventListener('pointermove',e=>{if(drag&&e.pointerId===drag.pointer){drag.y=e.clientY;locate();}});
 list.addEventListener('pointerup',e=>{if(drag&&e.pointerId===drag.pointer)finish();});
 list.addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pointer)finish(true);});
 list.addEventListener('lostpointercapture',e=>{if(drag&&e.pointerId===drag.pointer)finish(true);});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();finish(true);}});
 list.addEventListener('keydown',e=>{const handle=e.target.closest('.drag-handle');if(!handle||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key)||isBusy()||drag)return;e.preventDefault();const id=handle.closest('.page-row').dataset.id;const ids=rows().map(r=>r.dataset.id),i=ids.indexOf(id),j=i+(e.key==='ArrowUp'?-1:1);if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];onMove(ids,id);});
}
