import { test, expect } from './fixtures';

test('generated button endcaps stay round at wide widths and fit mobile wardrobes', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('.lobby-shell')).toBeVisible();
  await page.getByRole('button',{name:'내 아바타 꾸미기',exact:true}).first().click();
  const button = page.getByRole('button',{name:'스타일북',exact:true});
  await page.mouse.move(0,0);
  const samples: number[][][] = [];
  for (const width of ['280px','100%']) {
    await button.evaluate((el,width) => {el.style.width = width;},width);
    const shot = await button.screenshot({animations:'disabled'});
    samples.push(await page.evaluate(async base64 => {
      const image = new Image(); image.src = 'data:image/png;base64,'+base64; await image.decode();
      return [0,image.width-24].map(x => {
        const canvas = document.createElement('canvas');canvas.width=24;canvas.height=image.height;
        const context=canvas.getContext('2d')!;
        context.drawImage(image,x,0,24,image.height,0,0,24,image.height);
        return Array.from(context.getImageData(0,0,24,image.height).data);
      });
    },shot.toString('base64')));
  }
  for (let side=0;side<2;side++) {
    expect(samples[0][side].length).toBe(samples[1][side].length);
    const difference = samples[0][side].reduce((sum,value,index)=>sum+Math.abs(value-samples[1][side][index]),0)/samples[0][side].length;
    expect(difference).toBeLessThan(3);
  }
  await button.evaluate(el=>{el.style.removeProperty('width');});
  for (const width of [320,390,768,1440,1920]) {
    await page.setViewportSize({width,height:1000});
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x+box!.width).toBeLessThanOrEqual(width);
    expect(box!.height).toBeGreaterThanOrEqual(48);
    await button.screenshot({path:`../.local/screens/stylebook-button-${width}.png`});
  }
});
