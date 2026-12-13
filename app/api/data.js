export async function dataSF(dataset, parameters) {
  const url = new URL('https://data.sf.gov/resource/' + dataset + '.json')
  url.search = new URLSearchParams(parameters)
  const response = await fetch(url, {signal: AbortSignal.timeout(9500), next: {revalidate: 3600}})
  if (!response.ok) throw new Error('DataSF unavailable')
  return response.json()
}
