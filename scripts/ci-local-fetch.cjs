const originalFetch = globalThis.fetch
globalThis.fetch = (input, ...options) => {
  const url = new URL(input.url ?? input)
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    return Promise.reject(new Error('CI permits local fixtures only'))
  }
  return originalFetch(input, ...options)
}
