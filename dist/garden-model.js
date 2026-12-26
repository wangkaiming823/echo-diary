import {canIllustrate,dayNumber} from './companion-memory.js'
import {postOnThisDay} from './moments.js'

// A garden is a view of saved entries in the current account, not a second
// record store. Mood stamps become plants only once there's a real moment.
export function plantsFor(rows, hidden=new Set(), now=new Date()) {
  const plants=[]
  for(const row of rows) {
    if(!row?.id || hidden.has(row.id) || !Number.isFinite(row.time) || row.time>+now ||
      !Number.isFinite(dayNumber(row.time)) || !Number.isInteger(row.mood) || row.mood<0 ||
      row.mood>5 || !canIllustrate(row))continue
    const full=row.content.split(/[。！？!?\n]+|\.\s+/u).filter(line=>line.trim()).length>1
    plants.push({id:row.id,time:row.time,mood:row.mood,variant:Math.abs(row.time)%12,full})
  }
  return plants.sort((a,b)=>b.time-a.time)
}

// Visitors use the existing, conservative anniversary filter. Never re-surface
// things already being followed, dismissed, forgotten or marked as separate.
export function visitingNote(index,{hidden,dismissed,separate},plans,favorites,state,now) {
  const skip=new Set([...hidden,...dismissed,...separate,...index.choices.map(c=>c.id),
    state.id,...index.threads.flatMap(t=>(t.status==='pending'?t.sources:t.sources.slice(0,-1)).map(r=>r.id)),
    ...plans.map(p=>p.id)])
  const past=postOnThisDay(index.notes,now,{favorites,skip})
  if(past)return {...past,kind:Math.abs(dayNumber(past.row.time)+past.row.mood)%3}
}

// The public gift alphabet encodes only hand-picked flower species.
// No ids, timestamps, text, doubles, names, media or diary links.
// A receiver cannot supply HTML, a caption string or a redirect destination.
const alphabet='abcdef'
export function bouquetSelection(plants) {
  return plants.map(({mood},i)=>({mood,variant:(mood+i*5)%12,full:false}))
}
export function encodeGift(flowers,caption=0) {
  if(!Array.isArray(flowers)||flowers.length<1||flowers.length>9||!Number.isInteger(caption)||caption<0||caption>3)
    throw new Error('请选择花和题签')
  return '#flowers='+caption+flowers.map(f=>{
    if(!Number.isInteger(f?.mood)||f.mood<0||f.mood>5)
      throw new Error('请重新选花')
    return alphabet[f.mood]
  }).join('')
}
export function decodeGift(fragment) {
  const match=/^#flowers=([0-3])([a-f]{1,9})$/.exec(fragment)
  if(!match)return
  return {caption:Number(match[1]),flowers:bouquetSelection(Array.from(match[2],key=>({mood:alphabet.indexOf(key)})))}
}
