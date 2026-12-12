import { localEnrichment, normalizeEnrichment, normalizeTitle } from './enrichment.js'

// A single request covers all three outputs. The same fallback can already be on screen.
export async function enrich(record, { request, suggestTitle } = {}, fallback = localEnrichment(record.content)) {
  const content = record.content
  if (!content?.trim() || (!request && !suggestTitle)) return fallback
  const controller = new AbortController()
  let timer
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(fallback)
    }, 5000)
  })
  async function organize() {
    if (request) {
      const result = await request(content, controller.signal)
      return normalizeEnrichment(content, result) || fallback
    }
    const title = normalizeTitle(content, await suggestTitle(content, controller.signal))
    return title ? { ...fallback, summary: title } : fallback
  }
  try {
    return await Promise.race([organize(), deadline])
  } catch {
    return fallback
  } finally {
    clearTimeout(timer)
  }
}
