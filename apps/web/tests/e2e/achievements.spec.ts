import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { achievementWriteSchema, emblemWriteSchema, type AchievementDefinition, type Emblem, type EarnedEmblem } from '@croebet/shared';
import { lucideIconNodes } from '@croebet/shared/lucide-icon-nodes';
import { startPublicApi } from '../public-api-fixture';

const user={id:'93089d02-0b34-4b78-9d3e-f2679c190b5b',username:'Tonho',displayName:'Tonho',role:'admin'};
let definitions: AchievementDefinition[]=[];
let signedIn=true;
let unavailable=false;
let closeApi:(()=>Promise<void>)|undefined;
const couponId = "93089d02-0b34-4b78-9d3e-f2679c190b5c";
const date = "2026-11-29T15:00:00.000Z";
const coupon = { id: couponId, code: "BETA", amount: 4, limit: null, startsAt: null, endsAt: null, paused: false, version: 1, redeemed: 1, distributed: 4, linkedToEmblem: true, status: "Ativo" };
let beta: Emblem | null;
let earned: EarnedEmblem[];
let showcase: string[];
async function readBody(req: import("node:http").IncomingMessage) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw);
}
const definition=():AchievementDefinition=>({id:randomUUID(),name:'Só mais uma',icon:'playing-cards',imageUrl:'',color:null,metric:'games',gameId:null,active:true,hasGrants:true,order:0,version:1,levels:[1,25,100].map((target,i)=>({id:randomUUID(),target,color:null,imageUrl:'',description:`Complete ${target} partidas.`,locked:i===0}))});
test.beforeAll(async()=>{closeApi=await startPublicApi(()=>signedIn?user:null,async(req,res)=>{
  const path=new URL(req.url??'/','http://fixture').pathname;
  if(path==='/api/v1/auth/csrf'){res.setHeader('content-type','application/json');res.end(JSON.stringify({token:'fixture'}));return true;}
  if(path===`/api/v1/media/${user.id}.webp`){res.setHeader('content-type','image/png');res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'));return true;}
  if(path==='/api/v1/admin/media'){res.setHeader('content-type','application/json');res.end(JSON.stringify({items:[{id:user.id,url:`/api/v1/media/${user.id}.webp`,name:'Emblema.png',width:96,height:96,bytes:100,createdAt:'2026-11-20T12:00:00Z'}],hasMore:false}));return true;}
  const send = (value: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(value)); return true; };
  if (path.startsWith("/api/v1/admin/audit/")) return send({ items: [], hasMore: false });
  if (path === "/api/v1/admin/games") return send({ items: [] });
  if (path === "/api/v1/admin/coupons") return send({ items: [coupon], hasMore: false, total: 1, counts: { Todos: 1, Ativo: 1, Agendado: 0, Pausado: 0, Expirado: 0, Esgotado: 0, Arquivado: 0 } });
  if (path === `/api/v1/admin/coupons/${couponId}`) return send({ coupon, redemptions: { items: [], hasMore: false }, audit: { items: [], hasMore: false } });
  if (path === "/api/v1/admin/emblems") {
    if (req.method === "GET") return send({ items: beta ? [beta] : [] });
    const input = emblemWriteSchema.parse(await readBody(req));
    beta = { ...input, color: input.color ?? null, id: randomUUID(), version: 1, archivedAt: null, hasGrants: false };
    return send(beta);
  }
  if (beta && [`/api/v1/admin/emblems/${beta.id}/archive`, `/api/v1/admin/emblems/${beta.id}/restore`].includes(path) && req.method === "POST") {
    const { version } = await readBody(req);
    if (version !== beta.version) throw Error("Versão esperada para alterar publicação.");
    const archive = path.endsWith("/archive");
    beta = { ...beta, archivedAt: archive ? date : null, active: !archive, version: version + 1 };
    return send({ ok: true });
  }
  if (beta && path === `/api/v1/admin/emblems/${beta.id}`) {
    if (req.method === "PATCH") {
      const input = emblemWriteSchema.parse(await readBody(req));
      if (input.version !== beta.version) throw Error("Versão esperada para salvar emblema.");
      beta = { ...beta, ...input, color: input.color ?? null, version: beta.version + 1 };
    }
    return send(beta);
  }
  if (beta && path === `/api/v1/admin/emblems/${beta.id}/recipients`) {
    return send({ items: [{ id: user.id, username: user.username, earnedAt: earned[0]?.earnedAt ?? null, source: earned.length ? "couponHistory" : null }],
      total: 1, pending: earned.length ? 0 : 1, before: date, hasMore: false });
  }
  if (beta && path === `/api/v1/admin/emblems/${beta.id}/distribute`) {
    const input = await readBody(req);
    if (!beta.active || input.type !== "couponHistory" || input.version !== beta.version || input.before !== date) throw Error("Prévia esperada para distribuir.");
    beta.hasGrants = true;
    earned = [{ id: beta.id, name: beta.name, description: beta.description, imageUrl: beta.imageUrl, earnedAt: date, isNew: true,
      color: beta.color, level: null, iconNode: [["path", { d: "M4 4h16v16H4z" }]] }];
    return send({ granted: 1 });
  }
  if (path === "/api/v1/me/emblems") return send(beta?.archivedAt ? { items: [], showcase: [] } : { items: earned, showcase });
  if (path === "/api/v1/me/emblems/showcase") {
    showcase = (await readBody(req)).ids;
    return send({ ids: showcase });
  }
  if (path === "/api/v1/profiles/Tonho") return send({ username: user.username, displayName: user.displayName, avatarUrl: null,
    activity: { timeZone: "America/Sao_Paulo", days: Array.from({ length: 365 }, (_, index) => ({
      date: new Date(Date.UTC(2025, 10, 29 + index)).toISOString().slice(0, 10), games: 0, wins: 0, dailyBonuses: 0, coupons: 0,
    })) }, hasEmblems: Boolean(earned.length),
    emblems: earned.filter(emblem => showcase.includes(emblem.id)).map(emblem => ({ id: emblem.id, name: emblem.name, description: emblem.description,
      iconNode: emblem.iconNode, imageUrl: emblem.imageUrl, earnedAt: emblem.earnedAt, level: emblem.level, color: emblem.color })) });
  if(!path.startsWith('/api/v1/admin/achievements')&&path!=='/api/v1/me/achievements')return false;
  res.setHeader('content-type','application/json');
  if(path==='/api/v1/me/achievements'){
    if(!signedIn){res.statusCode=401;res.end('{}');return true;}
    if(unavailable){res.statusCode=503;res.end('{}');return true;}
    return send({
      stats: { currentStreak: 3, games: 18, lostCroins: 10 },
      items: definitions.filter(item => item.active).map(({ id, name, icon, imageUrl, color, metric, gameId, levels }) => ({
        id, name, icon, imageUrl, color, metric, gameId, iconNode: lucideIconNodes[icon], current: 18,
        levels: levels.map(({ locked, ...level }) => ({
          ...level, iconNode: level.icon ? lucideIconNodes[level.icon] : null, unlockedAt: locked ? '2026-11-20T12:00:00.000Z' : null,
        })),
      })),
    });
  }
  if (req.method === "DELETE") {
    const entry = definitions.find(item => path.endsWith(item.id));
    const payload = await readBody(req);
    if (!entry || payload.version !== entry.version || entry.hasGrants) {
      res.statusCode = 409;
      return send({ error: { message: "Esta conquista já tem desbloqueios." } });
    }
    definitions = definitions.filter(item => item !== entry);
    return send({ ok: true });
  }
  const statusChange = definitions.find(entry => [
    `/api/v1/admin/achievements/${entry.id}/archive`, `/api/v1/admin/achievements/${entry.id}/restore`,
  ].includes(path));
  if (statusChange && req.method === "POST") {
    const { version } = await readBody(req);
    if (version !== statusChange.version) throw Error("Versão esperada para alterar publicação.");
    const archive = path.endsWith("/archive");
    Object.assign(statusChange, { archivedAt: archive ? date : null, active: !archive, version: version + 1 });
    return send({ ok: true });
  }
  if (path === `/api/v1/admin/achievements/${definitions[0]?.id}/recipients`) {
    const items = definitions[0].hasGrants
      ? [{ id: user.id, username: user.username, earnedAt: date, source: "progress" }] : [];
    return send({ items, total: items.length, pending: 0, before: date, hasMore: false });
  }
  if(req.method==='GET'){
    const item=definitions.find(d=>path.endsWith(d.id));res.end(JSON.stringify(path==='/api/v1/admin/achievements'?{items:definitions}:item));return true;
  }
  let raw='';for await(const chunk of req)raw+=chunk;
  const parsed=achievementWriteSchema.safeParse(JSON.parse(raw));
  if(!parsed.success){res.statusCode=400;res.end(JSON.stringify({error:{message:parsed.error.issues[0].message}}));return true;}
  const body=parsed.data;
  const old=definitions.find(d=>path.endsWith(d.id));
  const saved={...body,id:old?.id??randomUUID(),version:(old?.version??0)+1,hasGrants:old?.hasGrants??false,levels:body.levels.map(l=>({...l,locked:old?.levels.find(o=>o.id===l.id)?.locked??false}))};
  definitions=old?definitions.map(d=>d.id===old.id?saved:d):[...definitions,saved];res.end(JSON.stringify(saved));return true;
});});
test.afterAll(async()=>{await closeApi?.();});
test.beforeEach(async({context})=>{signedIn=true;unavailable=false;definitions=[definition()];beta=null;earned=[];showcase=[];await context.addCookies([{name:'croebet-session',value:'achievement-fixture',url:'http://127.0.0.1:3100'}]);});

test('conquistas reúne coleção e progresso confirmado na mesma página',async({page,isMobile})=>{
  await page.goto('/conquistas');
  if(isMobile)await page.getByRole('button',{name:'Abrir menu',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Navegação principal'}).filter({visible:true}).getByRole('link',{name:'Conquistas',exact:true})).toBeVisible();
  if(isMobile)await page.keyboard.press('Escape');
  await expect(page.getByRole('region',{name:'Minha coleção'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Progresso'})).toBeVisible();
  const progress=page.getByRole('progressbar',{name:'Só mais uma'});
  await expect(progress).toHaveAttribute('aria-valuenow','18');await expect(progress).toHaveAttribute('aria-valuemax','25');
  await expect(page.getByRole('heading',{name:'Só mais uma'})).toBeVisible();
  await expect(page.getByText('Nível 1',{exact:true})).toBeVisible();
  await page.getByText('Ver níveis',{exact:true}).click();
  await expect(page.getByText('Nível 2 · Complete 25 partidas.')).toBeVisible();
});
test('admin cria conquista com níveis livres, edita e desativa sem trocar o design público',async({page})=>{
  await page.goto('/admin/conquistas');
  await page.getByRole('link',{name:'Criar conquista',exact:true}).click();
  await page.getByLabel('Nome',{exact:true}).fill('Volto amanhã');
  await page.getByRole('combobox',{name:/^Métrica/}).selectOption('dailyStreak');
  await page.getByLabel('Meta',{exact:true}).fill('3');await page.getByLabel('Descrição',{exact:true}).fill('Resgate por 3 dias seguidos.');
  for(let i=1;i<=4;i++){
    await page.getByRole('button',{name:'Adicionar nível',exact:true}).click();
    await page.getByLabel('Meta',{exact:true}).nth(i).fill(String((i+1)*3));
    await page.getByLabel('Descrição do nível',{exact:true}).nth(i-1).fill(`Resgate por ${(i+1)*3} dias seguidos.`);
  }
  await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/conquistas\/[a-f0-9-]+$/);
  await expect(page.getByLabel('Meta',{exact:true})).toHaveCount(5);
  await page.reload();await expect(page.getByLabel('Nome',{exact:true})).toHaveValue('Volto amanhã');
  await page.getByLabel('Nome',{exact:true}).fill('Volto sempre');
  await page.getByRole('switch',{name:'Conquista ativa'}).click();
  await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();
  await expect(page.getByText('Conquista salva.',{exact:true})).toBeVisible();
  await page.goto('/conquistas');await expect(page.getByRole('heading',{name:'Volto sempre',exact:true})).toHaveCount(0);
});
test('admin altera métrica e meta já conquistada e consulta os destinatários', async ({ page }) => {
  const item = definitions[0];
  await page.goto(`/admin/conquistas/${item.id}`);
  await page.getByRole('combobox', { name: /^Métrica/ }).selectOption('wins');
  await page.getByLabel('Meta', { exact: true }).first().fill('10');
  await expect(page.getByText(/os níveis exibidos serão recalculados/)).toBeVisible();
  await page.getByRole('button', { name: 'Salvar conquista' }).click();
  await expect(page.getByText('Conquista salva.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: /^Métrica/ })).toHaveValue('wins');
  await expect(page.getByLabel('Meta', { exact: true }).first()).toHaveValue('10');
  await page.getByRole('button', { name: 'Consultar histórico' }).click();
  await expect(page.getByRole('list', { name: 'Destinatários' })).toContainText('@Tonho');
  await expect(page.getByRole('button', { name: /Revogar/ })).toHaveCount(0);
});
test('visitante redireciona e falha de serviço permite retentativa sem zerar o progresso',async({page})=>{
  signedIn=false;await page.goto('/conquistas');await expect(page).toHaveURL('/');
  signedIn=true;unavailable=true;await page.goto('/conquistas');
  await expect(page.getByText('Não foi possível carregar suas conquistas.',{exact:true})).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Minha coleção'})).toBeVisible();
  unavailable=false;await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await expect(page.getByRole('progressbar',{name:'Só mais uma'})).toBeVisible();
});

test('admin seleciona, salva e remove o emblema do card',async({page})=>{
  const url=`/api/v1/media/${user.id}.webp`;
  await page.goto(`/admin/conquistas/${definitions[0].id}`);
  await page.getByRole('button',{name:'Selecionar imagem',exact:true}).first().click();
  await page.getByRole('checkbox',{name:'Selecionar Emblema.png',exact:true}).click();
  await page.getByRole('button',{name:'Usar imagem',exact:true}).click();
  await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();
  await expect(page.getByText('Conquista salva.',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('img',{name:'Emblema da conquista',exact:true})).toHaveAttribute('src',url);
  await page.goto('/admin/conquistas');
  await expect(page.getByRole('link', { name: /Só mais uma/ }).locator('img')).toHaveAttribute('src', url);
  await page.goto('/conquistas');
  await expect(page.getByRole('img',{name:'Emblema de Só mais uma',exact:true})).toHaveAttribute('src',url);
  await page.goto(`/admin/conquistas/${definitions[0].id}`);
  await page.getByRole('button',{name:'Remover imagem',exact:true}).click();
  await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();
  await expect(page.getByText('Conquista salva.',{exact:true})).toBeVisible();
  await page.goto('/conquistas');
  await expect(page.getByRole('img',{name:'Emblema de Só mais uma',exact:true})).toHaveCount(0);
  await expect(page.getByRole('progressbar',{name:'Só mais uma'})).toHaveAttribute('aria-valuenow','18');
});

test('admin salva imagem, ícone e cor por nível conquistado; remoção restaura herança',async({page})=>{
  const id=definitions[0].id;
  const url=`/api/v1/media/${user.id}.webp`;
  await page.goto(`/admin/conquistas/${id}`);
  const level = page.getByRole('group', { name: /^Nível 1(?: |$)/ });
  await level.getByRole('button', { name: 'Selecionar imagem', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Selecionar Emblema.png', exact: true }).click();
  await page.getByRole('button', { name: 'Usar imagem', exact: true }).click();
  await level.getByRole('button', { name: 'Selecionar ícone' }).click();
  await page.getByRole('searchbox', { name: 'Buscar ícones' }).fill('heart');
  await page.getByRole('button', { name: 'Selecionar heart', exact: true }).click();
  await page.getByLabel('Cor padrão',{exact:true}).fill('#42c0e3');
  await page.getByLabel('Cor do nível 1',{exact:true}).fill('#a8ff60');
  await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();
  await expect(page.getByText('Conquista salva.',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Cor padrão',{exact:true})).toHaveValue('#42c0e3');
  await expect(page.getByLabel('Cor do nível 1',{exact:true})).toHaveValue('#a8ff60');
  await expect(page.getByRole('img',{name:'Imagem do nível 1',exact:true})).toHaveAttribute('src',url);
  await expect(level.getByRole('button',{name:'Selecionar ícone'})).toContainText('heart');
  await page.goto('/conquistas');
  const card=page.getByRole('listitem').filter({has:page.getByRole('heading',{name:'Só mais uma'})});
  const image = card.getByRole('img',{name:'Emblema de Só mais uma'});
  await expect(image).toHaveAttribute('src',url);
  await expect(image.locator('..')).toHaveJSProperty('childElementCount',1);
  await expect(image).toHaveCSS('filter','none');
  const fill = card.getByRole('progressbar').locator('div');
  const progressColor = await fill.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.goto(`/admin/conquistas/${id}`);
  await level.getByRole('button',{name:'Usar cor padrão',exact:true}).click();
  await level.getByRole('button',{name:'Remover imagem',exact:true}).click();
  await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();
  await expect(page.getByText('Conquista salva.',{exact:true})).toBeVisible();
  await page.goto('/conquistas');
  await expect(card.locator('svg.lucide').first()).toHaveCSS('color','rgb(66, 192, 227)');
  await expect(fill).toHaveCSS('background-color',progressColor);
  await expect(card.getByRole('img')).toHaveCount(0);
  await expect(card.locator('svg path').first()).toHaveAttribute('d', String(lucideIconNodes.heart[0][1].d));
  await expect(page.getByRole('progressbar',{name:'Só mais uma'})).toHaveAttribute('aria-valuenow','18');
});

test("admin distribui Beta Tester para resgates anteriores e jogador destaca no perfil", async ({ page, isMobile }) => {
  await page.goto("/admin/conquistas?aba=emblemas");
  await expect(page).toHaveURL("/admin/conquistas");
  await page.getByRole("link", { name: "Criar conquista", exact: true }).click();
  await page.getByLabel("Como se ganha?").selectOption("manual");
  await expect(page.getByLabel("Meta", { exact: true })).toHaveCount(0);
  await page.getByLabel("Como se ganha?").selectOption("presence");
  await expect(page.getByLabel("Início (Brasília)")).toBeVisible();
  await page.getByLabel("Como se ganha?").selectOption("coupon");
  await expect(page.getByLabel("Início (Brasília)")).toHaveCount(0);
  await page.getByLabel("Cor padrão", { exact: true }).fill("#42c0e3");
  await page.getByLabel("Nome", { exact: true }).fill("Beta Tester");
  await page.getByLabel("Descrição", { exact: true }).fill("Participou do Beta do Croebet.");
  await page.getByLabel("Código", { exact: true }).fill("BETA");
  await page.getByRole("button", { name: "Buscar cupons" }).click();
  await page.getByLabel("Cupom vinculado").selectOption(couponId);
  await page.getByRole("button", { name: "Salvar conquista" }).click();
  await expect(page.getByRole("button", { name: "Prévia da distribuição" })).toBeVisible();
  expect(beta?.futureRedemptions).toBe(false);
  await expect(page.getByLabel("Cor padrão", { exact: true })).toHaveValue("#42c0e3");
  await page.getByRole("link", { name: "Voltar para conquistas", exact: true }).click();
  const betaLink = page.getByRole("link", { name: /Beta Tester/ });
  await expect(betaLink.locator("svg")).toHaveCSS("color", "rgb(66, 192, 227)");
  await expect(page.getByRole("link", { name: /Só mais uma/ }).locator("svg")).toBeVisible();
  await betaLink.click();
  await page.getByRole("button", { name: "Prévia da distribuição" }).click();
  await expect(page.getByText("1 a receber · 0 já receberam")).toBeVisible();
  const confirmDistribution = page.getByRole("button", { name: "Confirmar distribuição retroativa" });
  await expect(confirmDistribution).toBeDisabled();
  await expect(page.getByText(/A conquista está pausada/)).toBeVisible();
  await page.getByRole("switch", { name: "Conquista ativa" }).click();
  await expect(confirmDistribution).toBeDisabled();
  await page.getByRole("button", { name: "Salvar conquista" }).click();
  await expect(page.getByText("Conquista salva.", { exact: true })).toBeVisible();
  await expect(confirmDistribution).toHaveCount(0);
  await page.getByRole("button", { name: "Prévia da distribuição" }).click();
  await expect(confirmDistribution).toBeEnabled();
  expect(beta?.futureRedemptions).toBe(false);
  await confirmDistribution.click();
  await expect(page.getByText("Distribuição concluída: 1 conta(s).")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Excluir conquista" })).toHaveCount(0);
  await page.getByRole("button", { name: "Arquivar conquista" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar arquivamento" }).click();
  await expect(page).toHaveURL("/admin/conquistas");
  await expect(page.getByRole("link", { name: /Beta Tester/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Arquivadas/ }).click();
  await page.getByRole("link", { name: /Beta Tester/ }).click();
  await expect(page.getByRole("heading", { name: "Conquista arquivada" })).toBeVisible();
  await page.getByRole("button", { name: "Consultar histórico" }).click();
  await expect(page.getByText("Resgate anterior", { exact: false })).toBeVisible();

  await page.goto("/conquistas");
  await expect(page.getByRole("button", { name: "Destacar Beta Tester" })).toHaveCount(0);
  await page.goto(`/admin/conquistas/emblemas/${beta?.id}`);
  await page.getByRole("button", { name: "Reativar conquista" }).click();
  await page.getByRole("button", { name: "Confirmar reativação" }).click();
  await expect(page.getByRole("button", { name: "Arquivar conquista" })).toBeVisible();

  await page.goto("/conquistas");
  await expect(page.getByRole("button", { name: "Marcar como vistos" })).toBeVisible();
  const tile = page.getByRole("button", { name: "Destacar Beta Tester" });
  if (!isMobile) {
    await tile.hover();
    await expect(page.getByRole("tooltip")).toContainText("Participou do Beta do Croebet.");
  }
  await tile.click();
  await page.getByRole("button", { name: "Salvar destaques" }).click();
  await expect(page.getByText("Destaques do perfil salvos.")).toBeVisible();
  const highlight = page.getByRole("list", { name: "Destaques do perfil" }).getByRole("button", { name: "Beta Tester" });
  await expect(highlight).toBeVisible();
  await expect(highlight).toHaveText("");
  if (!isMobile) {
    await highlight.hover();
    await expect(page.getByRole("tooltip")).toContainText("Participou do Beta do Croebet.");
  }
  await highlight.click();
  await expect(page.getByRole("menuitem", { name: "Remover destaque" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/perfil/Tonho");
  await page.getByRole("button", { name: "Beta Tester" }).click();
  await expect(page.getByText("Participou do Beta do Croebet.", { exact: true })).toBeVisible();
});

test("admin arquiva conquista concedida e exclui cadastro sem concessões", async ({ page }) => {
  const item = definitions[0];
  await page.goto(`/admin/conquistas/${item.id}`);
  await expect(page.getByRole("button", { name: "Excluir conquista", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Arquivar conquista" }).click();
  await page.getByRole("button", { name: "Confirmar arquivamento" }).click();
  await expect(page).toHaveURL("/admin/conquistas");
  await expect(page.getByRole("link", { name: new RegExp(item.name) })).toHaveCount(0);
  await page.getByRole("button", { name: /Arquivadas/ }).click();
  await page.getByRole("link", { name: new RegExp(item.name) }).click();
  await page.getByRole("button", { name: "Consultar histórico" }).click();
  await expect(page.getByRole("list", { name: "Destinatários" })).toContainText("@Tonho");

  const unused = { ...definition(), name: "Criada por engano", hasGrants: false };
  unused.levels.forEach(level => { level.locked = false; });
  definitions.push(unused);
  await page.goto(`/admin/conquistas/${unused.id}`);
  await page.getByRole("button", { name: "Excluir conquista", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page).toHaveURL("/admin/conquistas");
  await expect(page.getByText(unused.name, { exact: true })).toHaveCount(0);
});
