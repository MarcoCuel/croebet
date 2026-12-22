import { test, expect } from '@playwright/test';
import { startPublicApi } from '../public-api-fixture';
let closeApi: (()=>Promise<void>) | undefined;
let unavailable=false;
let showLosers=false;
let expanded=false;
let ownPosition=false;
const avatar = (width: number, height: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="black"/></svg>`)}`;
test.beforeAll(async()=>{closeApi=await startPublicApi(()=>null,async(req,res)=>{
  if (!req.url?.startsWith('/api/v1/rankings?')) return false;
  const q=new URL(req.url,'http://fixture').searchParams;
  res.setHeader('content-type','application/json');
  if(unavailable){res.statusCode=503;res.end('{}');return true;}
  const category=q.get('category');
  const items=category==='losers' && !showLosers?[]:Array.from({length:expanded?10:4},(_,i)=>({userId:`93089d02-0b34-4b78-9d3e-f2679c190b${60+i}`,username:`Player${i}`,displayName:`Jogador ${i}`,avatarUrl:i===2?null:avatar(i===0?80:160,i===0?160:80),equippedHatUrl:i>=2?'/croin.png':undefined,position:i+1,value:category==='losers'?4-i:100-i,games:100}));
  res.end(JSON.stringify({category,period:q.get('period'),page:Number(q.get('page')),items,own:ownPosition?{userId:'93089d02-0b34-4b78-9d3e-f2679c190b99',username:'Own',displayName:'Minha conta',avatarUrl:null,position:11,value:175,games:100}:null,hasMore:expanded}));return true;
});});
test.afterEach(()=>{expanded=false;ownPosition=false;});
test.afterAll(async()=>{await closeApi?.();});
test('fotos verticais e horizontais mantêm recorte circular no destaque e na lista',async({page})=>{
  unavailable=false;await page.goto('/rankings');
  const wins=page.getByRole('region',{name:'Mais vitoriosos',exact:true});
  const images=wins.locator('[data-slot="avatar-image"]');
  await expect(images).toHaveCount(3);
  for(const image of await images.all()) {
    await expect(image).toBeVisible();
    await expect.poll(()=>image.evaluate((element: HTMLImageElement)=>{
      const style=getComputedStyle(element);
      const {width,height}=element.getBoundingClientRect();
      return element.complete && element.naturalWidth>0 && width===height &&
        style.objectFit==='cover' && parseFloat(style.borderTopLeftRadius)>=width/2;
    })).toBe(true);
    await expect(image.locator('..').locator('[data-slot="avatar-fallback"]')).toBeHidden();
  }
  const thirdPlace = wins.getByRole('link',{name:'Posição 3 Jogador 2',exact:true});
  await expect(thirdPlace.locator('[data-slot="avatar-fallback"]')).toBeVisible();
  await expect(thirdPlace.locator('[data-slot="avatar-hat"]')).toBeVisible();
  await expect(thirdPlace.locator('[data-slot="avatar"]')).toHaveCSS('width', '56px');
  await expect(wins.getByRole('link',{name:'Posição 1 Jogador 0',exact:true}).locator('[data-slot="avatar-hat"]')).toHaveCount(0);
  const fourthPlace = wins.getByRole('link',{name:'Jogador 3',exact:true});
  await expect(fourthPlace.locator('[data-slot="avatar-hat"]')).toBeVisible();
  await expect(fourthPlace.locator('[data-slot="avatar"]')).toHaveCSS('width', '40px');
});
test('cards seguem o pódio do Figma, filtros independentes e empty state',async({page})=>{
  unavailable=false;await page.goto('/rankings');
  const wins=page.getByRole('region',{name:'Mais vitoriosos',exact:true});
  const rich=page.getByRole('region',{name:'Mais ricos',exact:true});
  const losers=page.getByRole('region',{name:'Maiores perdedores',exact:true});
  const podium = wins.getByRole('list',{name:'Pódio de Mais vitoriosos'});
  await expect(podium.getByRole('listitem')).toHaveCount(3);
  const columns = await Promise.all((await podium.getByRole('listitem').all()).map(item => item.locator('a > span[aria-hidden]').last().boundingBox()));
  const [first,second,third] = columns;
  expect(second!.x).toBeLessThan(first!.x);
  expect(first!.x).toBeLessThan(third!.x);
  expect(first!.height).toBe(144);
  expect(second!.height).toBe(112);
  expect(third!.height).toBe(88);
  expect(Math.abs(first!.y + first!.height - second!.y - second!.height)).toBeLessThan(1);
  expect(Math.abs(first!.y + first!.height - third!.y - third!.height)).toBeLessThan(1);
  const list = wins.getByRole('list',{name:'Classificação de Mais vitoriosos'});
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByRole('listitem').first()).toHaveAttribute('value','4');
  await expect(rich.getByRole('navigation')).toHaveCount(0);
  await expect(losers.getByText('Ninguém perdeu ainda')).toBeVisible();
  await wins.getByRole('link',{name:'Geral',exact:true}).click();
  await expect(wins.getByRole('link',{name:'Geral',exact:true})).toHaveAttribute('aria-current','page');
  await expect(losers.getByRole('link',{name:'Este mês',exact:true})).toHaveAttribute('aria-current','page');
  await expect(rich.getByRole('link',{name:'Posição 1 Jogador 0',exact:true})).toHaveAttribute('href','/perfil/Player0');
  await expect(page.getByText('Vitórias e perdas por período.',{exact:false})).toHaveCount(0);
});
test('indisponibilidade oferece retentativa sem afirmar que não existem jogadores',async({page})=>{
  unavailable=true;await page.goto('/rankings');
  await expect(page.getByText('O placar ficou indisponível.',{exact:true})).toHaveCount(3);
  unavailable=false;await page.getByRole('link',{name:'Tentar novamente',exact:true}).first().click();
  await expect(page.getByRole('list',{name:'Pódio de Mais ricos'})).toBeVisible();
});

test('maiores perdedores mostra derrotas na lista, com singular e plural',async({page})=>{
  unavailable=false;showLosers=true;
  try {
    await page.goto('/rankings');
    const losers=page.getByRole('region',{name:'Maiores perdedores',exact:true});
    await expect(losers.getByText('4derrotas',{exact:true})).toBeVisible();
    await expect(losers.getByText('1derrota',{exact:true})).toBeVisible();
    await expect(losers.getByText('Croins',{exact:true})).toHaveCount(0);
    await losers.getByRole('link',{name:'Geral',exact:true}).click();
    await expect(losers.getByRole('link',{name:'Geral',exact:true})).toHaveAttribute('aria-current','page');
    await expect(losers.getByText('4derrotas',{exact:true})).toBeVisible();
  } finally {showLosers=false;}
});

 test('rolagem acumula posições, permite retentativa e reinicia ao trocar período', async ({page}) => {
  unavailable=false;expanded=true;
  const requests: number[] = [];
  let fail = true;
  await page.route('**/api/v1/rankings?**', async route => {
    const query = new URL(route.request().url()).searchParams;
    const current = Number(query.get('page'));
    requests.push(current);
    if (fail) { await route.fulfill({status:503, json:{}}); return; }
    const items = Array.from({length:10}, (_,i) => ({userId:`93089d02-0b34-4b78-9d3e-${String(current*10+i).padStart(12,'0')}`,username:`Extra${current*10+i}`,displayName:`Extra ${current*10+i}`,avatarUrl:null,position:(current-1)*10+i+1,value:10,games:100}));
    await route.fulfill({json:{category:query.get('category'),period:query.get('period'),page:current,items,own:null,hasMore:current<3}});
  });
  await page.goto('/rankings');
  const wins = page.getByRole('region',{name:'Mais vitoriosos',exact:true});
  const list = wins.getByRole('list',{name:'Classificação de Mais vitoriosos'});
  const scroll = wins.getByRole('region',{name:'Posições de Mais vitoriosos',exact:true});
  const podium = wins.getByRole('list',{name:'Pódio de Mais vitoriosos'});
  await expect(scroll).toHaveCSS('border-radius', '12px');
  const initialHeight = await wins.evaluate(element => element.getBoundingClientRect().height);
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await expect.poll(() => scroll.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  await wins.locator('[aria-live="polite"]').scrollIntoViewIfNeeded();
  await expect(wins.getByText('Não foi possível carregar mais posições.')).toBeVisible();
  await expect(list.getByRole('listitem')).toHaveCount(7);
  fail=false;
  await wins.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await expect(list.getByRole('listitem')).toHaveCount(17);
  await wins.locator('[aria-live="polite"]').scrollIntoViewIfNeeded();
  await expect(list.getByRole('listitem')).toHaveCount(27);
  await expect(wins.getByRole('list',{name:'Pódio de Mais vitoriosos'}).getByRole('listitem')).toHaveCount(3);
  expect(requests.filter(value => value===3).length).toBeGreaterThan(0);
  await expect(wins.getByRole('link',{name:'Próxima',exact:true})).toHaveCount(0);
  expect(await wins.evaluate(element => element.getBoundingClientRect().height)).toBe(initialHeight);
  // Only the list moves: the podium remains outside the scroll container.
  expect(await scroll.locator('ol').count()).toBe(1);
  expect(await podium.evaluate(element => element.parentElement?.hasAttribute('data-lenis-prevent'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(pageHeight);
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expanded=false;
  await wins.getByRole('link',{name:'Geral',exact:true}).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
 });

test('própria posição fica dentro do bloco da lista e some ao ser carregada', async ({page}) => {
  unavailable=false;expanded=true;ownPosition=true;
  let release: (() => void) | undefined;
  const ready = new Promise<void>(resolve => { release=resolve; });
  await page.route('**/api/v1/rankings?**', async route => {
    await ready;
    const query = new URL(route.request().url()).searchParams;
    const own={userId:'93089d02-0b34-4b78-9d3e-f2679c190b99',username:'Own',displayName:'Minha conta',avatarUrl:null,position:11,value:175,games:100};
    await route.fulfill({json:{category:query.get('category'),period:query.get('period'),page:2,items:[own],own,hasMore:false}});
  });
  await page.goto('/rankings');
  const card=page.getByRole('region',{name:'Mais ricos',exact:true});
  const scroll=card.getByRole('region',{name:'Posições de Mais ricos',exact:true});
  const footer=card.getByText('Sua posição:',{exact:false});
  try {
    await expect(footer).toBeVisible();
    expect(await footer.evaluate(element => element.parentElement === element.previousElementSibling?.parentElement && element.previousElementSibling?.hasAttribute('data-lenis-prevent'))).toBe(true);
    const before=await footer.boundingBox();
    await scroll.evaluate(element => { element.scrollTop=element.scrollHeight; });
    await expect.poll(async () => (await footer.boundingBox())?.y).toBe(before?.y);
  } finally { release?.(); }
  await expect(footer).toHaveCount(0);
  await expect(scroll.locator('li[value="11"]')).toContainText('Minha conta');
});

test('prévia abre apenas no avatar e nome, sem acionar pelo espaço ou pódio', async ({page, isMobile}) => {
  test.skip(isMobile, 'Hover usa ponteiro de mouse.');
  unavailable=false;
  await page.goto('/rankings');
  const card=page.getByRole('region',{name:'Mais ricos',exact:true});
  const preview=page.locator('[data-slot="hover-card-content"]');
  const row=card.getByRole('list',{name:'Classificação de Mais ricos'}).getByRole('link');
  await row.hover({position:{x:1,y:1}});
  await page.waitForTimeout(500);
  await expect(preview).toHaveCount(0);
  await row.locator('[data-slot="avatar"]').hover();
  await expect(preview).toBeVisible();
  await row.hover({position:{x:1,y:1}});
  await expect(preview).toHaveCount(0);
  await row.locator('[data-profile-name]').hover();
  await expect(preview).toBeVisible();
  await page.getByRole('heading',{name:'Mais ricos',exact:true}).hover();
  await expect(preview).toHaveCount(0);
  const leader=card.getByRole('link',{name:'Posição 1 Jogador 0',exact:true});
  await leader.locator('span[aria-hidden="true"]').last().hover();
  await page.waitForTimeout(500);
  await expect(preview).toHaveCount(0);
});
