import {fetchWeekly} from './_lib/weekly.mjs'

const fail=status=>new Response(null,{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
}})
// No diary, cookie, user identifier or search term is passed to fetchWeekly.
async function week(request) {
  if (request.method!=='GET') return fail(405)
  if (request.url.includes('?')) return fail(400)
  try {
    const data=await fetchWeekly()
    if (data.items.length) {
      const left=Math.ceil((86400000-((data.updatedAt+28800000)%86400000))/1000)
      const ttl=Math.min(1800,left)
      return Response.json(data,{headers:{
        'Cache-Control':'public, max-age=0, s-maxage='+ttl+', stale-while-revalidate='+Math.min(180,Math.max(0,left-ttl)),
        'X-Content-Type-Options':'nosniff',
      }})
    }
  } catch {}
  return fail(503)
}

export default {fetch:week}
