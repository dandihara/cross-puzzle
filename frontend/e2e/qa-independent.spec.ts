import { test, expect } from './fixtures';
import { currentStageWords } from './stage-words';
async function open(page: any, w: any) {
  await page.getByRole('button', {name: new RegExp(`^${w.row+1}행 ${w.col+1}열`)}).click();
  if (await page.locator('.crossing-choices').isVisible()) await page.locator('.crossing-choices button').filter({hasText: `${w.number}번 ${w.direction === 'across' ? '가로' : '세로'}`}).click();
  await expect(page.getByLabel('선택한 낱말의 정답')).toBeVisible();
}
async function play(page: any) {
  await page.goto('/');
  await page.locator('.cabinet-crossword button').click();
  await page.getByRole('button', {name:'스테이지 1', exact:true}).click();
  await expect(page.locator('.arcade')).toBeVisible();
  const words = await currentStageWords(page);
  await open(page,words[0]);
  return words;
}

for (const correct of [true,false]) test(`independent held draft queued ${correct ? 'correct' : 'wrong'} preserves other selection and focus`, async ({page}) => {
  const words = await play(page);
  let release!:()=>void, started!:()=>void;
  const gate = new Promise<void>(r=>release=r), seen = new Promise<void>(r=>started=r);
  const submits: any[]=[];
  await page.route('**/api/games/crossword/attempts/*',async route=>{
    if(route.request().method()==='PUT') {
      const body=route.request().postDataJSON();
      if(body.action==='draft'){ started(); await gate; }
      if(body.action==='submit')submits.push(body);
    }
    await route.continue();
  });
  const input=page.getByLabel('선택한 낱말의 정답');
  await input.fill(correct ? words[0].answer : '힣'.repeat(words[0].answer.length));
  await seen;
  await input.press('Enter');
  await input.press('Escape');
  await open(page,words[1]);
  await input.fill('나');
  release();
  await expect.poll(()=>submits.length).toBe(1);
  await expect(page.locator('.crossword')).not.toHaveAttribute('aria-busy','true');
  await expect(page.locator('.active-clue')).toHaveText(words[1].clue);
  await expect(input).toHaveValue('나');
  await expect(input).toBeFocused();
  expect(submits[0].word_id).toBe(words[0].id);
  await page.screenshot({path:`../.local/qa-specialist/queued-${correct}.png`,fullPage:true});
});

for (const [width,height] of [[320,740],[390,844],[568,320]]) test(`independent popup input fits ${width}x${height}`,async({page})=>{
  await page.setViewportSize({width,height});
  const words = await play(page);
  const score=await page.locator('.score-lcd strong').evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el);
    const text=range.getBoundingClientRect(), lcd=el.parentElement!.getBoundingClientRect();
    return {left:text.left,right:text.right,lcdLeft:lcd.left,lcdRight:lcd.right};
  });
  expect(score.left).toBeGreaterThanOrEqual(score.lcdLeft);
  expect(score.right).toBeLessThanOrEqual(score.lcdRight);
  const input=page.getByLabel('선택한 낱말의 정답');
  await input.fill('힣'.repeat(words[0].answer.length));
  await input.press('Enter');
  await expect(input).toHaveValue('');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const box=await page.locator('.answer-popover').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x+box!.width).toBeLessThanOrEqual(width);
  await page.screenshot({path:`../.local/qa-specialist/popup-${width}x${height}.png`,fullPage:true});
  await input.press('Escape');
  await expect(page.locator('.answer-popover')).toHaveCount(0);
});

test('independent uncertain draft replay is idempotent and needs a fresh explicit submit',async({page})=>{
  const words = await play(page);
  let release!:()=>void, started!:()=>void;
  const gate=new Promise<void>(r=>release=r), seen=new Promise<void>(r=>started=r);
  const drafts:string[]=[], submits:any[]=[];
  await page.route('**/api/games/crossword/attempts/*',async route=>{
    if(route.request().method()!=='PUT')return route.continue();
    const body=route.request().postDataJSON();
    if(body.action==='submit')submits.push(body);
    if(body.action==='draft'){
      drafts.push(body.request_id);
      if(drafts.length===1){
        started();await gate;
        const response=await route.fetch();expect(response.ok()).toBe(true);
        return route.fulfill({status:503,json:{detail:'QA uncertain draft'}});
      }
    }
    await route.continue();
  });
  const input=page.getByLabel('선택한 낱말의 정답');
  await input.fill(words[0].answer);await seen;await input.press('Enter');release();
  const reconnect=page.getByRole('button',{name:'재연결',exact:true});
  await expect(reconnect).toBeVisible();expect(submits).toHaveLength(0);
  await reconnect.click();await expect(reconnect).toHaveCount(0);
  expect(drafts).toEqual([drafts[0],drafts[0]]);expect(submits).toHaveLength(0);
  await open(page,words[0]);await expect(input).toHaveValue(words[0].answer);
  await input.press('Enter');await expect(input).toHaveCount(0);expect(submits).toHaveLength(1);
});

test('independent held WebP icons leave profile-ready mobile games playable and decode intact',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  const imageRequests:string[]=[];
  page.on('request',request=>{if(request.url().includes('playpop-icons-v1.'))imageRequests.push(new URL(request.url()).pathname);});
  let release!:()=>void, started!:()=>void;
  const gate=new Promise<void>(r=>release=r), seen=new Promise<void>(r=>started=r);
  await page.route('**/assets/playpop-icons-v1.webp',async route=>{started();await gate;await route.continue();});
  await page.goto('/',{waitUntil:'domcontentloaded'});await seen;
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await expect(page.locator('.lobby-loading')).toHaveCount(0);
  await expect(page.locator('.cabinet-crossword button')).toBeEnabled();
  await expect(page.locator('.cabinet-gomoku button')).toBeEnabled();
  await expect(page.locator('.cabinet-reversi button')).toBeEnabled();
  release();await expect(page.locator('.lobby-shell')).toBeVisible();
  const asset=await page.request.get('/assets/playpop-icons-v1.webp');
  expect(asset.ok()).toBe(true);expect.soft(asset.headers()['content-type']).toContain('image/webp');
  const icons=page.locator('.playpop-icon:visible');
  expect(await icons.count()).toBeGreaterThan(0);
  for(const icon of await icons.all()){
    expect(await icon.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain('playpop-icons-v1.webp');
    const box=await icon.boundingBox();expect(box!.width).toBeGreaterThan(0);expect(box!.height).toBeGreaterThan(0);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'../.local/qa-specialist/webp-cold-mobile320.png',fullPage:true});
  expect(imageRequests).toContain('/assets/playpop-icons-v1.webp');
  expect(imageRequests).not.toContain('/assets/playpop-icons-v1.png');
  await page.evaluate(()=>{
    const gallery=document.createElement('section');gallery.id='qa-icon-crops';
    gallery.style.cssText='position:fixed;inset:0;z-index:99999;background:white;display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:8px;align-content:start';
    ['crossword','gomoku','reversi','wardrobe','sound','home','trophy','settings'].forEach((kind,index)=>{
      const figure=document.createElement('div');figure.style.cssText='text-align:center;font:10px sans-serif;color:black';
      const icon=document.createElement('span');icon.className='playpop-icon';
      icon.style.cssText=`display:block;width:60px;height:60px;margin:auto;background-position:${index%4*100/3}% ${index<4?0:100}%`;
      const label=document.createElement('div');label.textContent=kind;figure.append(icon,label);gallery.append(figure);
    });document.body.append(gallery);
  });
  await expect(page.locator('#qa-icon-crops .playpop-icon')).toHaveCount(8);
  await page.locator('#qa-icon-crops').screenshot({path:'../.local/qa-specialist/webp-all-eight-crops.png'});
});

for(const recovery of ['button','online'])test(`independent ${recovery} replay recovery retains queued Enter and pending submission`,async({page})=>{
  const words = await play(page);
  let replayStarted!:()=>void, releaseReplay!:()=>void;
  const replaySeen=new Promise<void>(r=>replayStarted=r), gate=new Promise<void>(r=>releaseReplay=r);
  let submitStarted!:()=>void, releaseSubmit!:()=>void;
  const submitSeen=new Promise<void>(r=>submitStarted=r), submitGate=new Promise<void>(r=>releaseSubmit=r);
  let drafts=0, submits=0;
  await page.route('**/api/games/crossword/attempts/*',async route=>{
    if(route.request().method()!=='PUT')return route.continue();
    const body=route.request().postDataJSON();
    if(body.action==='submit'){submits++;submitStarted();await submitGate;}
    if(body.action==='draft'){
      drafts++;
      if(drafts===1){const response=await route.fetch();expect(response.ok()).toBe(true);return route.fulfill({status:503,json:{detail:'QA replay pending'}});}
      if(drafts===2){replayStarted();await gate;}
    }
    return route.continue();
  });
  const input=page.getByLabel('선택한 낱말의 정답');
  await input.fill(words[0].answer);
  const reconnect=page.getByRole('button',{name:'재연결',exact:true});
  await expect(reconnect).toBeVisible();
  if(recovery==='button')await reconnect.click();
  else await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await replaySeen;
  try{
    // Replay is a draft save too: the enabled form must retain one explicit submission.
    await open(page,words[0]);await expect(input).toHaveValue(words[0].answer);
    await input.press('Enter');await input.press('Enter');expect(submits).toBe(0);
  }finally{releaseReplay();}
  try{
    await expect.poll(()=>submits).toBe(1);
    await submitSeen;
    await expect(page.getByRole('button',{name:'정답!',exact:true})).toBeDisabled();
  }finally{releaseSubmit();}
  await expect(input).toHaveCount(0);expect(submits).toBe(1);
});
