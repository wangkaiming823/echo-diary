import {fetchWeekly} from '../discovery/weekly.mjs'

// Only this identical, public response may be shared by the edge cache.
// No diary, cookie, user identifier or search term is passed to fetchWeekly.
export default async function week(req,res) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if (req.method!=='GET' || req.url.includes('?')) {
    res.statusCode=req.method!=='GET'?405:400
    return res.end()
  }
  try {
    const data=await fetchWeekly()
    if (data.items.length) {
      const left=Math.ceil((86400000-((data.updatedAt+28800000)%86400000))/1000)
      const ttl=Math.min(1800,left)
      res.setHeader('Cache-Control','public, max-age=0, s-maxage='+ttl+', stale-while-revalidate='+Math.min(180,Math.max(0,left-ttl)))
      res.setHeader('Content-Type','application/json; charset=utf-8')
      return res.end(JSON.stringify(data))
    }
  } catch {}
  res.statusCode=503
  res.end()
}
