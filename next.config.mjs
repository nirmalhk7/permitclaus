export default {
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    '/api/president': ['./app/api/search/addresses.json.gz', './.factory/droids/*.md', './workshop/.lean/depth'],
    '/api/evidence': ['./app/api/search/addresses.json.gz'],
    '/api/research': ['./app/api/search/addresses.json.gz'],
    '/api/search': ['./app/api/search/addresses.json.gz'],
    '/api/suggestions': ['./app/api/search/addresses.json.gz'],
  }
}
