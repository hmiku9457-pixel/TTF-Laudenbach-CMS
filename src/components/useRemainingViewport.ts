import {useEffect,useRef} from 'react';

/** Size sticky side panels to the remaining viewport, without locking the main editor. */
export function useRemainingViewport<T extends HTMLElement>(){
 const ref=useRef<T>(null);
 useEffect(()=>{
  let frame=0,previous='';
  const update=()=>{
   frame=0;
   const node=ref.current;
   if(!node)return;
   const height=Math.max(300,Math.round(window.innerHeight-Math.max(12,node.getBoundingClientRect().top)-12))+'px';
   if(height!==previous||node.style.getPropertyValue('--workspace-height')!==height){
    node.style.setProperty('--workspace-height',height);
    previous=height;
   }
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  const observer=new ResizeObserver(schedule);
  if(ref.current){observer.observe(ref.current);if(ref.current.parentElement)observer.observe(ref.current.parentElement);}
  window.addEventListener('resize',schedule);
  window.addEventListener('scroll',schedule,{capture:true,passive:true});
  // The ranking workspace is mounted after the data request.
  update();
  return()=>{observer.disconnect();window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);if(frame)cancelAnimationFrame(frame);};
 });
 return ref;
}
