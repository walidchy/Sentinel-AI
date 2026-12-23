import {useId,useRef,useState,type KeyboardEvent} from 'react'
import {Check,Copy} from 'lucide-react'
import {currentLanguage} from './i18n'
import {snippets} from './snippets'
import './code.css'

/** Strings, numbers and variables are enough to read a payload. */
function Highlighted({code}:{code:string}){
  return code.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\$\w+|\b\d+\b)/).map((part,i)=>i%2
    ?<span key={i} className={part.startsWith('$')?'code-name':/^\d/.test(part)?'code-number':'code-string'}>{part}</span>:part)
}

export default function CodeTabs(){
  const [active,setActive]=useState(0)
  const [copied,setCopied]=useState(false)
  const tabs=useRef<HTMLDivElement>(null)
  const id=useId()
  const fr=currentLanguage()==='fr'
  const shown=snippets[active]
  function move(event:KeyboardEvent){
    const step=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0
    if(!step)return
    event.preventDefault()
    const next=(active+step+snippets.length)%snippets.length
    select(next)
    tabs.current?.querySelectorAll('button')[next].focus()
  }
  function select(next:number){setActive(next);setCopied(false)}
  return <div className="code-tabs">
    <div className="code-bar"><div role="tablist" aria-label={fr?'Exemples d’intégration':'Integration examples'} ref={tabs} onKeyDown={move}>
      {snippets.map((snippet,i)=><button key={snippet.name} type="button" role="tab" id={id+'tab'+i} aria-selected={i===active} aria-controls={id+'panel'} tabIndex={i===active?0:-1} onClick={()=>select(i)}>{snippet.name}</button>)}
    </div><button type="button" className="code-copy" onClick={()=>void navigator.clipboard.writeText(shown.code).then(()=>setCopied(true),()=>setCopied(false))}>
      {copied?<Check size={14} aria-hidden="true"/>:<Copy size={14} aria-hidden="true"/>}<span aria-live="polite">{copied?(fr?'Copié':'Copied'):(fr?'Copier':'Copy')}</span>
    </button></div>
    <pre role="tabpanel" id={id+'panel'} aria-labelledby={id+'tab'+active} tabIndex={0}><code><Highlighted code={shown.code}/></code></pre>
  </div>
}
