export function enableSidebarResize(){
 const handle=document.getElementById('sidebar-resizer'),shell=document.querySelector('.app');
 let width=280,drag=null;
 const maximum=()=>Math.max(220,Math.min(600,shell.clientWidth-320));
 function set(value){width=Math.max(220,Math.min(maximum(),value));shell.style.setProperty('--sidebar-width',width+'px');handle.setAttribute('aria-valuemin','220');handle.setAttribute('aria-valuemax',maximum());handle.setAttribute('aria-valuenow',Math.round(width));}
 function persist(){try{localStorage.setItem('pagewise-sidebar-width',String(width));}catch{}}
 try{const saved=Number(localStorage.getItem('pagewise-sidebar-width'));if(saved>=220)width=saved;}catch{}
 set(width);
 handle.addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary)return;e.preventDefault();drag={id:e.pointerId,x:e.clientX,width};handle.setPointerCapture(e.pointerId);handle.focus();document.documentElement.classList.add('resizing-sidebar');});
 handle.addEventListener('pointermove',e=>{if(drag&&e.pointerId===drag.id)set(drag.width+e.clientX-drag.x);});
 function finish(e){if(!drag||e.pointerId!==drag.id)return;drag=null;document.documentElement.classList.remove('resizing-sidebar');if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);persist();}
 handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);handle.addEventListener('lostpointercapture',finish);
 handle.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();set(e.key==='Home'?220:e.key==='End'?maximum():width+(e.key==='ArrowRight'?20:-20));persist();});
 window.addEventListener('resize',()=>set(width));
}