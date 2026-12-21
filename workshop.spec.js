const {test,expect}=require('@playwright/test')
test.use({channel:'chrome',viewport:{width:320,height:800}})
const parcel='http://localhost:3200/?address=425+Brannan+St&id=366575&view=streets'
test('parcel suggestions submit once and show real progress and audited sources',async({page})=>{
  const questions=['What does CMUO mean here?','What measurements are missing?','How do I estimate fees?']
  let loads=0
  const messages=[]
  await page.route('**/api/suggestions',route=>{
    loads++
    return route.fulfill({json:{questions}})
  })
  await page.route('**/api/president',route=>{
    messages.push(route.request().postDataJSON())
    return route.fulfill({contentType:'application/x-ndjson',body:[
      {activity:'Noel is reviewing zoning'},
      {reply:'Check the mapped district.',audit:'PASS',sources:[{url:'https://sfplanning.org/',date:'2026-12-13',evidence:'District map'}],assumptions:['Approximate boundary'],calculations:[],issues:[]}
    ].map(x=>JSON.stringify(x)+'\n').join('')})
  })
  await page.goto(parcel)
  const chat=page.getByRole('complementary',{name:'PermitClaus'})
  const chips=questions.map(name=>chat.getByRole('button',{name}))
  for(const chip of chips) await expect(chip).toBeVisible()
  expect(new Set(await Promise.all(chips.map(async chip=>(await chip.boundingBox()).y))).size).toBe(1)
  await page.getByRole('button',{name:'Aerial'}).click()
  await chat.getByRole('button',{name:questions[0]}).press('Enter')
  await expect(chat).toContainText('Check the mapped district.')
  expect(loads).toBe(1)
  expect(messages.map(m=>m.message)).toEqual([questions[0]])
  await chat.locator('summary').click()
  await expect(chat.getByRole('link')).toHaveAttribute('href','https://sfplanning.org/')
  await expect(chat).toContainText('Approximate boundary')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})
test('disabled workshop cannot start model runs',async({request})=>{
  const origin='http://localhost:3200'
  const response=await request.post(origin+'/api/suggestions',{headers:{origin},data:{address:'425 Brannan St',id:'366575'}})
  expect(response.status()).toBe(503)
})

test('fallback chips use the selected parcel and send its full question',async({page})=>{
  await page.setViewportSize({width:583,height:854})
  await page.route('**/api/suggestions',route=>route.fulfill({status:503,json:{error:'Workshop unavailable'}}))
  await page.route('**/api/lot?*',route=>{
    const id=new URL(route.request().url()).searchParams.get('id')
    return route.fulfill({json:id==='3787033'?{zoning_code:'CMUO',boundsFeet:[76,125]}:{zoning_code:'P',boundsFeet:[365,540]}})
  })
  await page.route('**/api/president',route=>route.fulfill({status:503,json:{error:'Live chat needs local Workshop setup.'}}))
  await page.goto(parcel)
  const chat=page.getByRole('complementary',{name:'PermitClaus'})
  const brannanQuestions=['What does CMUO zoning mean for 425 Brannan St?',
    'What should I verify about the approximate 76 × 125 ft lot at 425 Brannan St?',
    'How can I estimate permit fees for work at 425 Brannan St?']
  const brannanChips=brannanQuestions.map(name=>chat.getByRole('button',{name}))
  for(const chip of brannanChips) await expect(chip).toBeVisible()
  expect(new Set(await Promise.all(brannanChips.map(async chip=>(await chip.boundingBox()).y))).size).toBe(1)
  await expect(chat.getByText('Planning resources')).toHaveCount(0)
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('400 Van Ness Ave')
  await page.keyboard.press('Enter')
  await expect(brannanChips[0]).toHaveCount(0)
  const question='What does P zoning mean for 400 Van Ness Ave?'
  const vanNessChip=chat.getByRole('button',{name:question})
  await expect(vanNessChip).toBeVisible()
  const sent=page.waitForRequest('**/api/president')
  await vanNessChip.press('Enter')
  expect((await sent).postDataJSON()).toMatchObject({address:'400 Van Ness Ave',id:'454341',message:question})
  await expect(chat.getByRole('alert')).toContainText('Live chat needs local Workshop setup.')
  await expect(chat.getByRole('textbox')).toHaveValue(question)
})

test('an address change discards late suggestions and activity',async({page})=>{
  let release
  const hold=new Promise(resolve=>{release=resolve})
  await page.route('**/api/suggestions',async route=>{
    const {id}=route.request().postDataJSON()
    if(id==='366575') await hold
    await route.fulfill({json:{questions:[id==='366575'?'Old parcel?':'New parcel?','What costs apply?','Which rules apply?']}})
  })
  await page.goto(parcel)
  await expect(page.getByText('Checking for suggestions…')).toBeVisible()
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('400 Van Ness Ave')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button',{name:'New parcel?'})).toBeVisible()
  release()
  await expect(page.getByRole('button',{name:'Old parcel?'})).toHaveCount(0)
})

test('400 Van Ness shared 3D view rotates and preserves the parcel across maps',async({page})=>{
  await page.goto('http://localhost:3200/?address=400+Van+Ness+Ave&id=454341&view=3d')
  const scene=page.getByLabel('3D neighborhood')
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible()
  await expect(page.getByText(/[1-9]\d* buildings/)).toBeVisible({timeout:15000})
  await scene.focus()
  const start=await scene.screenshot()
  await page.keyboard.press('ArrowRight')
  expect(await scene.screenshot()).not.toEqual(start)
  for(const name of ['Aerial','Streets']){
    await page.getByRole('button',{name}).click()
    await expect(page.locator('.leaflet-overlay-pane path[fill-rule=evenodd]:not([fill=none])')).toBeVisible()
  }
  await page.getByRole('combobox',{name:'San Francisco address'}).fill('400 Van Ness Ave, Oakland')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/No matches. Enter a San Francisco address/)).toBeVisible()
  await expect(page.getByRole('listbox',{name:'Address matches',includeHidden:true}).getByRole('option')).toHaveCount(0)
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible()
  expect(new URL(page.url()).searchParams.get('id')).toBe('454341')
})
