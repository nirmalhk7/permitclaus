const noindex = [{ key: 'X-Robots-Tag', value: 'noindex' }]

export default {
  devIndicators: false,
  async headers() {
    return [
      { source: '/api/:path*', headers: noindex },
      ...['address', 'id', 'view'].map(key => ({
        source: '/',
        has: [{ type: 'query', key }],
        headers: noindex
      }))
    ]
  },
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    '/api/president': ['./app/api/search/addresses.json.gz', './.factory/droids/*.md', './workshop/.lean/depth'],
    '/api/evidence': ['./app/api/search/addresses.json.gz'],
    '/api/research': ['./app/api/search/addresses.json.gz'],
    '/api/search': ['./app/api/search/addresses.json.gz'],
    '/api/suggestions': ['./app/api/search/addresses.json.gz'],
  }
}
