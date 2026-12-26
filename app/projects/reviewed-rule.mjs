const section = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-18322'
export function supportedRule(url, label) {
  return url === section && typeof label === 'string' && /^(?:§|section|sec\.?)\s*134$/i.test(label.trim())
}
export function safeRuleEvidence(report) {
  const rule = report?.sources?.rule
  if (!rule || supportedRule(rule.url, rule.datasetOrSection)) return report
  return {...report, sources:{...report.sources,rule:{...rule,url:null,datasetOrSection:'Unverified legacy rule — review required',status:'unavailable',effectiveVersion:null}}}
}
