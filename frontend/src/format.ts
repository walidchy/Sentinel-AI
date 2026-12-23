import {currentLanguage} from './i18n'

export const str=(v:unknown)=>String(v??'')
export const pretty=(v:unknown)=>str(v).replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())
export const pct=(v:unknown)=>typeof v==='number'?v.toLocaleString(currentLanguage(),{style:'percent',minimumFractionDigits:1,maximumFractionDigits:1}):'—'
export const num=(v:unknown)=>typeof v==='number'?v.toLocaleString(currentLanguage(),{maximumFractionDigits:4}):'—'
export const time=(v:unknown)=>typeof v==='string'?new Date(v).toLocaleString(currentLanguage()):'—'
export const obj=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{}
