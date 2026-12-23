import { useRef } from 'react'
import type { ComponentType } from 'react'
import { X } from './icons'

type Link<T>={id:T;label:string;Icon:ComponentType<{size?:number}>}
export function PhoneNav<T extends string>({links,active,go}:{links:Link<T>[];active:T;go:(id:T)=>void}){
  const sheet=useRef<HTMLDialogElement>(null)
  const primary=['home','daily','pens','health']
  function item({id,label,Icon}:Link<T>){
    return <button type="button" key={id} aria-current={active===id?'page':undefined} onClick={()=>{sheet.current?.close();go(id)}}>
      <Icon size={21}/><span>{label}</span>
    </button>
  }
  return <>
    <nav className="dock" aria-label="เมนูหลัก">
      {links.filter(t=>primary.includes(t.id)).map(item)}
      <button aria-haspopup="dialog" className={!primary.includes(active)?'current':''} onClick={()=>sheet.current?.showModal()}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
        <span>เพิ่มเติม</span>
      </button>
    </nav>
    <dialog ref={sheet} className="more-sheet" aria-label="เมนูเพิ่มเติม">
      <header className="dialog-head"><h2>เมนูเพิ่มเติม</h2><button className="icon-button" aria-label="ปิดเมนู" onClick={()=>sheet.current?.close()}><X/></button></header>
      <div className="more-links">{links.filter(t=>!primary.includes(t.id)).map(item)}</div>
    </dialog>
  </>
}
