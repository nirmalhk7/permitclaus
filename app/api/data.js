export async function dataSF(dataset, parameters, signal) {
  const url = new URL('https://data.sf.gov/resource/' + dataset + '.json')
  url.search = new URLSearchParams(parameters)
  const deadline = AbortSignal.timeout(9500)
  const budget = signal ? AbortSignal.any([signal,deadline]) : deadline
  // A stalled parcel connection gets one fresh attempt inside the original deadline.
  const retry = dataset === 'acdm-wktn'
  const first = retry ? AbortSignal.any([budget,AbortSignal.timeout(4000)]) : budget
  async function read(signal) {
    signal.throwIfAborted()
    const response = await fetch(url, {signal, next: {revalidate: 3600}})
    if (!response.ok) throw Object.assign(new Error('DataSF unavailable'),{status:response.status})
    return response.json()
  }
  try {
    return await read(first)
  } catch (error) {
    budget.throwIfAborted()
    if (!retry || !(first.aborted || error.name==='TimeoutError' || error.name==='TypeError' ||
      [502,503,504].includes(error.status))) throw error
    return read(budget)
  }
}
