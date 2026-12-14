export default {
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    '/api/research': ['./app/api/search/addresses.json.gz'],
    '/api/search': ['./app/api/search/addresses.json.gz'],
    '/api/suggestions': ['./app/api/search/addresses.json.gz'],
  }
}
