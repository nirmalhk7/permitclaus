// Keep both endpoints together. A unit rate cannot authorize a lump sum.
const figure=String.raw`(\d[\d,]*(?:\.\d+)?)(?:\s*(million\b|thousand\b|[km]\b))?`
const currency=String.raw`(?:\$|\bUSD\b)`
const range=String.raw`(?:\s*(?:[-–—]|\bto\b)\s*(?:(${currency})\s*)?${figure})?`
const perArea=String.raw`(?:per\s+|\/\s*)(?:square\s*(?:foot|feet)|sq\.?\s*(?:ft\.?|foot|feet)|ft[²2])|psf\b`
const prices=new RegExp(String.raw`(?:(${currency})\s*)?${figure}${range}(?:\s*(dollars?\b|USD\b))?(?:\s*(${perArea}|(?:per\s+|\/\s*)[a-z]+))?`,'gi')

const areaUnit=new RegExp('^(?:'+perArea+')$','i')
const unsupportedMoney=/\b(?:\d+\s+grand|(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million)\s+dollars?)\b/i

// A quote must contain the entire price expression, including a preceding range endpoint.
export function completeQuote(body,quote){
  const start=body.indexOf(quote)
  if(start<0)return false
  const end=start+quote.length
  for(const match of body.matchAll(prices)){
    if(match.index>=end)break
    const stop=match.index+match[0].length
    if(stop>start&&(match.index<start||stop>end)&&amounts(match[0]).length)return false
  }
  return true
}

function cents(number,scale){
  const factor=/^m/i.test(scale)?1e6:/^(k|thousand)/i.test(scale)?1e3:1
  return Math.round(Number(number.replaceAll(',',''))*factor*100)
}
export function amounts(text){
  const result=[]
  if(unsupportedMoney.test(text))result.push({low:NaN,high:NaN})
  for(const [,prefix,a,scaleA,second,b,scaleB,suffix,unit] of String(text).matchAll(prices)){
    if(!prefix&&!second&&!suffix&&!unit)continue
    const low=cents(a,scaleA??(second?undefined:scaleB))
    result.push({low,high:b?cents(b,scaleB):low,rate:unit?(areaUnit.test(unit)||unit.toLowerCase()):false})
  }
  return result
}
export function quotedRate({evidence},lowCents,highCents){
  return amounts(evidence).some(p=>p.rate===true&&p.low===lowCents&&p.high===highCents)
}
function statements(row){
  return [row.text,...(Array.isArray(row.assumptions)?row.assumptions:[])]
}
export function supportedCosts(row,calculations){
  const allowed=row.sources.flatMap(s=>amounts(s.evidence))
  for(const c of calculations){
    if(c.lowUSD==null||c.highUSD==null)continue
    allowed.push({low:Math.round(c.lowUSD*100),high:Math.round(c.highUSD*100),rate:false})
    allowed.push(...amounts(c.rate.evidence).filter(p=>p.rate))
  }
  return statements(row).every(text=>amounts(text).every(claim=>allowed.some(p=>
    p.rate===claim.rate&&(claim.low===claim.high?[p.low,p.high].includes(claim.low):
      p.low===claim.low&&p.high===claim.high))))
}

const measurement=String.raw`(\d+(?:\.\d+)?)[\s-]*(inches\b|inch\b|in\b|feet\b|foot\b|ft\b|["″'′])`
const after=new RegExp(String.raw`\b((?:maximum |allowed )?depth(?:\s+(?:cap|limit))?|depthIn|availableIn|depth allowance)\s*(?:(?:of|is|at|equals|to)\s*|[:=]\s*)?${measurement}`,'gi')
const before=new RegExp(String.raw`${measurement}[\s-]*(deep|in depth|depth(?: limit| cap)?|cap)\b`,'gi')
function inches(value,unit){return Number(value)*(/^(?:feet|foot|ft|['′])/i.test(unit)?12:1)}

function measurements(text){
  const values=[]
  for(const [,label,n,u] of text.matchAll(after))values.push([label,inches(n,u)])
  for(const [,n,u,label] of text.matchAll(before))values.push([label,inches(n,u)])
  return values
}
const isLimit=label=>/maximum|allowed|limit|cap|available|allowance/i.test(label)
function matchingOptions(text,calculations){
  const words=s=>' '+s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' '
  const sentence=words(text)
  const named=calculations.filter(c=>sentence.includes(words(c.name)))
  return named.length?named:calculations
}

export function requestedDepthMatches(message,calculations,revision){
  for(const sentence of String(message).split(/[.!?]\s+/)){
    const options=matchingOptions(sentence,calculations)
    for(const [label,n] of measurements(sentence)){
      if(isLimit(label)){
        if(n!==calculations[0]?.availableIn)return false
      }else if(!revision&&!options.some(c=>c.depthIn===n))return false
    }
  }
  return true
}

export function consistentDepth(row,role,calculations){
  const limit=calculations[0]?.availableIn??row.availableIn
  const texts=statements(row)
  if(role==='regulation'&&row.rule)texts.push(row.rule.evidence)
  for(const text of texts.flatMap(s=>String(s).split(/[.!?]\s+/))){
    const values=measurements(text)
    if(!calculations.length&&/\b(?:fits?|complies|passes|feasible)\b/i.test(text)&&
      (values.length||/\b(?:depth|setback|addition|footprint)\b/i.test(text)))return false
    const options=matchingOptions(text,calculations)
    for(const [label,value] of values){
      if(role==='regulation'||isLimit(label)){
        if(value!==limit)return false
      }else if(!options.some(c=>c.depthIn===value))return false
    }
  }
  return true
}
