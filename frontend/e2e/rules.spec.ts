import { test, expect } from './fixtures';

test('generated upper-right rule icons open brief mobile-safe dialogs and restore focus', async ({page}) => {
  test.setTimeout(90000);
  for (const viewport of [{width:1440,height:1000},{width:390,height:844},{width:320,height:568},{width:568,height:320}]) {
    await page.setViewportSize(viewport);
    for (const kind of ['crossword','gomoku','reversi'] as const) {
      const title = {crossword:'낱말 퍼즐',gomoku:'오목',reversi:'오델로'}[kind];
      await page.goto('/');
      await expect(page.locator('.lobby-shell')).toBeVisible();
      await page.locator(`.cabinet-${kind} button`).click();
      if (kind === 'crossword') {
        await expect(page.locator('.stage-grid,.arcade')).toBeVisible();
        if (await page.locator('.stage-grid').isVisible()) await page.getByRole('button',{name:'스테이지 1',exact:true}).click();
        await expect(page.locator('.arcade')).toBeVisible();
      }
      const trigger = page.getByRole('button',{name:`${title} 게임 규칙`,exact:true});
      await expect(trigger).toBeVisible();
      expect(await trigger.locator('img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
      const target = await trigger.boundingBox();
      expect(target!.width).toBeGreaterThanOrEqual(44);
      expect(target!.height).toBeGreaterThanOrEqual(44);
      const header = await page.locator('.board-header,.masthead').boundingBox();
      expect(Math.abs(target!.x+target!.width-header!.x-header!.width)).toBeLessThanOrEqual(16);
      await trigger.click();
      const dialog = page.getByRole('dialog',{name:`${title} 게임 규칙`,exact:true});
      await expect(dialog).toBeVisible();
      const close = await dialog.getByRole('button',{name:'게임 규칙 닫기',exact:true}).boundingBox();
      expect(close!.width).toBeGreaterThanOrEqual(44);
      expect(close!.height).toBeGreaterThanOrEqual(44);
      const lines = await dialog.locator('li').count();
      expect(lines).toBeGreaterThanOrEqual(3);
      expect(lines).toBeLessThanOrEqual(4);
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x+box!.width).toBeLessThanOrEqual(viewport.width);
      expect(box!.y+box!.height).toBeLessThanOrEqual(viewport.height);
      if (viewport.width === 390) await page.screenshot({path:`../.local/screens/rules-${kind}-mobile.png`,fullPage:true});
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await dialog.getByRole('button',{name:'확인',exact:true}).click();
      await expect(dialog).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  }
});
