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
  for(const name of questions) await expect(chat.getByRole('button',{name})).toBeVisible()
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
  await page.getByRole('combobox').fill('400 Van Ness Ave')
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
  await page.getByRole('combobox').fill('400 Van Ness Ave, Oakland')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/No matches. Enter a San Francisco address/)).toBeVisible()
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(page.getByText(/Approximate lot boundary · 0787001/)).toBeVisible()
  expect(new URL(page.url()).searchParams.get('id')).toBe('454341')
})
