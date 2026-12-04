import { tokenHash } from "../../dist/modules/auth/security.js";
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { createDatabase } from '../../dist/db/client.js';
import { uploadMedia, readMedia, deleteMedia, deleteMediaBatch, cleanupMedia, updateMedia, readMediaUsages } from '../../dist/modules/media/service.js';
import { saveMediaFolder, readMediaFolders, deleteMediaFolder, moveMedia } from '../../dist/modules/media/folders.js';
import { createGame, readGame, saveGame } from '../../dist/modules/games/service.js';
import { readAchievementDefinition, saveAchievement } from '../../dist/modules/achievements/service.js';
import { readSeo, saveSeo } from '../../dist/modules/admin/seo.js';
import { readMenus, saveMenu } from '../../dist/modules/menus/service.js';
import { gameCreateSchema } from '@croebet/shared';
test('PostgreSQL: upload, exclusão com desvinculação e limpeza com retentativa', async t => {
  if(!process.env.TEST_DATABASE_URL)throw Error('Configure TEST_DATABASE_URL com banco exclusivo test migrado.');
  const {pool}=createDatabase(process.env.TEST_DATABASE_URL); let verified=false;
  const users=[],games=[],media=[],achievements=[],pages=[];
  let previousSeo, previousMenu;
  t.after(async()=>{try{if(verified){
    if(previousSeo) await pool.query('update seo_settings set data=$1,version=$2 where id=1',[previousSeo.data,previousSeo.version]);
    else if(previousMenu) await pool.query('delete from seo_settings where id=1');
    if(previousMenu) await pool.query('update navigation_menus set items=$1,version=$2 where location=$3',[JSON.stringify(previousMenu.items),previousMenu.version,previousMenu.location]);
    await pool.query('delete from pages where id=any($1::uuid[])',[pages]);
    await pool.query('delete from achievement_levels where achievement_id=any($1::uuid[])',[achievements]);
    await pool.query('delete from achievement_definitions where id=any($1::uuid[])',[achievements]);
    await pool.query('delete from games where id=any($1::uuid[])',[games]);
    await pool.query('delete from media_assets where id=any($1::uuid[])',[media]);
    await pool.query('delete from sessions where user_id=any($1::uuid[])',[users]);
    await pool.query('delete from users where id=any($1::uuid[])',[users]);
  }}finally{await pool.end();}});
  assert.equal((await pool.query('select environment from application_environment where id=1')).rows[0]?.environment,'test'); verified=true;
  async function actor(role){const name=`Media_${randomUUID().replaceAll('-','').slice(0,12)}`;const id=(await pool.query('insert into users(username,display_name,password_hash,role) values($1,$1,$1,$2) returning id',[name,role])).rows[0].id;users.push(id);const hash=tokenHash(randomUUID());await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",[hash,id]);return{id,hash};}
  const admin=await actor('admin'), user=await actor('user');
  const files=new Map(); let fail=false;
  const storage={put:async(k,b)=>files.set(k,b),remove:async k=>{if(fail)throw Error('S3 unavailable');files.delete(k);}};
  const bytes=await sharp({create:{width:600,height:300,channels:3,background:'red'}}).png().toBuffer();
  await assert.rejects(uploadMedia(pool,storage,user.id,user.hash,bytes,'image/png','a.png'),{code:'NOT_FOUND'});
  const item=await uploadMedia(pool,storage,admin.id,admin.hash,bytes,'image/png','capa.png');media.push(item.id);
  assert.equal((await readMedia(pool,'capa',0)).items.some(i=>i.id===item.id),true);
  await assert.rejects(updateMedia(pool,user.id,user.hash,item.id,{title:'Título',description:'Descrição'}),{code:'NOT_FOUND'});
  const updated=await updateMedia(pool,admin.id,admin.hash,item.id,{title:'Título único',description:'Descrição de teste'});
  assert.equal(updated.title,'Título único');
  assert.equal((await readMedia(pool,'Título único',0)).items.some(i=>i.id===item.id),true);
  const imageSeo={image:`https://example.com${item.url}?v=1#hero`,imageAlt:'Capa antiga'};
  const input=gameCreateSchema.parse({slug:`media-${randomUUID()}`,name:'Mídia',enabled:false,imageUrl:item.url,seo:{...imageSeo,title:'Título preservado'}});
  const game=await createGame(pool,admin.id,admin.hash,input);games.push(game.id);
  const badgeInput={name:'Emblema',icon:'award',imageUrl:item.url,metric:'games',active:false,order:0,version:0,
    levels:[{id:randomUUID(),target:1,description:'Uma partida.',imageUrl:item.url}]};
  const badge=await saveAchievement(pool,admin.id,admin.hash,null,badgeInput);achievements.push(badge.id);
  const { rows: [page] } = await pool.query(`insert into pages(slug,title,document,status,seo) values ($1,'Página','[]','trash',$2) returning id`,
    [`midia-${randomUUID()}`, { ...imageSeo, description: 'Descrição preservada' }]);
  pages.push(page.id);
  previousMenu=(await readMenus(pool)).menus.find(menu=>menu.location==='main');
  previousSeo=(await pool.query('select data,version from seo_settings where id=1')).rows[0];
  const globalSeo=await readSeo(pool);
  const seo=await saveSeo(pool,admin.id,admin.hash,{...globalSeo,...imageSeo,home:{...globalSeo.home,...imageSeo}});
  const keep={id:randomUUID(),type:'custom',label:'Outro destino',newTab:false,url:`https://example.com/?img=${item.url}`};
  const remove={...keep,id:randomUUID(),label:'Remover',url:item.url};
  const menu=await saveMenu(pool,admin.id,admin.hash,'main',{version:previousMenu.version,items:[...previousMenu.items,remove,keep]});
  const [usage] = await readMediaUsages(pool, [item.id]);
  assert.deepEqual(new Set(usage.labels), new Set([
    'Capa · Mídia', 'Compartilhamento · Mídia', 'Conquista · Emblema', 'Conquista · Emblema (nível de 1)',
    'Página · Página', 'SEO padrão do site', 'SEO da Home', 'Menu · Remover',
  ]));
  assert.equal(usage.preservedForDixit, false);

  await assert.rejects(deleteMedia(pool,user.id,user.hash,item.id),{code:'NOT_FOUND'});
  await deleteMedia(pool,admin.id,admin.hash,item.id.toUpperCase());
  const gameWithoutImage=await readGame(pool,game.id,true);
  assert.equal(gameWithoutImage.imageUrl,null);
  assert.deepEqual(gameWithoutImage.seo,{title:'Título preservado',description:'',image:'',imageAlt:'',index:true});
  assert.equal(gameWithoutImage.version,game.version+1);
  await assert.rejects(saveGame(pool,admin.id,admin.hash,game.id,{...input,imageUrl:null,seo:{},version:game.version}),{code:'VERSION_CONFLICT'});
  const badgeWithoutImage=await readAchievementDefinition(pool,badge.id);
  assert.equal(badgeWithoutImage.imageUrl,'');
  assert.equal(badgeWithoutImage.levels[0].imageUrl,'');
  assert.equal(badgeWithoutImage.icon,badge.icon);
  assert.equal(badgeWithoutImage.version,badge.version+1);
  assert.deepEqual((await pool.query('select status,seo,version from pages where id=$1',[page.id])).rows[0],
    {status:'trash',seo:{description:'Descrição preservada'},version:2});
  const nextSeo=await readSeo(pool);
  assert.deepEqual(nextSeo,{...seo,image:'',imageAlt:'',home:{...seo.home,image:'',imageAlt:''},version:seo.version+1});
  assert.deepEqual((await readMenus(pool)).menus.find(entry=>entry.location==='main'),
    {...menu,items:[...previousMenu.items,keep],version:menu.version+1});
  assert.equal((await readMedia(pool,'capa',0)).items.some(i=>i.id===item.id),false);
  await assert.rejects(saveAchievement(pool,admin.id,admin.hash,null,badgeInput),{code:'MEDIA_UNAVAILABLE'});
  await assert.rejects(createGame(pool,admin.id,admin.hash,{...input,slug:`media-${randomUUID()}`}),{code:'MEDIA_UNAVAILABLE'});
  fail=true;await assert.rejects(cleanupMedia(pool,storage,'test'));assert.equal(files.size,1);
  fail=false;await cleanupMedia(pool,storage,'test');assert.equal(files.size,0);
  assert.equal((await pool.query('select 1 from media_assets where id=$1',[item.id])).rows.length,0);
  const audit=await pool.query('select action from admin_audit where target_id=$1 order by created_at',[item.id]);
  assert.deepEqual(audit.rows.map(r=>r.action),['media.created','media.updated','media.deleted']);
});

test('PostgreSQL: pastas preservam imagens, destinos e URLs ao organizar a biblioteca', async t => {
  if (!process.env.TEST_DATABASE_URL) throw Error('Configure TEST_DATABASE_URL com banco exclusivo test migrado.');
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  let actor;
  const folders = [];
  const ids = [];
  t.after(async () => {
    try {
      if (!actor) return;
      await pool.query('delete from media_assets where id=any($1::uuid[])', [ids]);
      await pool.query('delete from media_folders where id=any($1::uuid[])', [folders]);
      await pool.query('delete from sessions where user_id=$1', [actor]);
      await pool.query('delete from users where id=$1', [actor]);
    } finally { await pool.end(); }
  });
  assert.equal((await pool.query('select environment from application_environment where id=1')).rows[0]?.environment, 'test');
  const token = randomUUID().slice(0, 8);
  const username = `Pastas_${token}`;
  actor = (await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,$1,'admin') returning id", [username])).rows[0].id;
  const hash = tokenHash(randomUUID());
  await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [hash, actor]);
  async function folder(name, parentId = null) {
    const item = await saveMediaFolder(pool, actor, hash, null, { name, parentId });
    folders.push(item.id);
    return item;
  }
  const root = await folder(`Dixit-${token}`);
  const child = await folder(root.name, root.id);
  const collision = await folder(`Cartas-${token}`);
  const draft = await folder(collision.name, root.id);
  await assert.rejects(saveMediaFolder(pool, actor, hash, null, { name: root.name.toUpperCase(), parentId: null }), { code: 'MEDIA_FOLDER_DUPLICATE' });
  await assert.rejects(saveMediaFolder(pool, actor, hash, root.id, { name: root.name, parentId: child.id }), { code: 'MEDIA_FOLDER_CYCLE' });
  await assert.rejects(deleteMediaFolder(pool, actor, hash, root.id), { code: 'MEDIA_FOLDER_DUPLICATE' });
  await saveMediaFolder(pool, actor, hash, draft.id, { name: `Cartas antigas-${token}`, parentId: root.id });
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).png().toBuffer();
  const storage = { put: async () => {} };
  const image = await uploadMedia(pool, storage, actor, hash, bytes, 'image/png', `imagem-${token}.png`, root.id);
  ids.push(image.id);
  const unfiled = await uploadMedia(pool, storage, actor, hash, bytes, 'image/png', `outra-${token}.png`);
  ids.push(unfiled.id);
  assert.deepEqual((await readMedia(pool, token, 0, root.id)).items.map(item => item.id), [image.id]);
  await assert.rejects(moveMedia(pool, actor, hash, [unfiled.id, randomUUID()], child.id), { code: 'MEDIA_UNAVAILABLE' });
  assert.deepEqual((await readMedia(pool, token, 0, null)).items.map(item => item.id), [unfiled.id]);
  await moveMedia(pool, actor, hash, [image.id, unfiled.id, unfiled.id], child.id);
  assert.equal((await readMedia(pool, token, 0, child.id)).items.length, 2);
  await moveMedia(pool, actor, hash, [image.id], root.id);
  await deleteMediaFolder(pool, actor, hash, root.id);
  assert.equal((await readMediaFolders(pool)).find(item => item.id === child.id)?.parentId, null);
  const [promoted] = (await readMedia(pool, token, 0, null)).items;
  assert.equal(promoted.id, image.id);
  assert.equal(promoted.url, image.url);
  assert.equal((await readMedia(pool, token, 0, child.id)).items[0].url, unfiled.url);

  const batch = [image.id, randomUUID(), unfiled.id, image.id];
  await assert.rejects(deleteMediaBatch(pool, actor, tokenHash(randomUUID()), batch), { code: 'NOT_FOUND' });
  assert.equal((await readMedia(pool, token, 0)).items.length, 2);
  await deleteMediaBatch(pool, actor, hash, batch);
  await deleteMediaBatch(pool, actor, hash, batch);
  assert.deepEqual((await readMedia(pool, token, 0)).items, []);
  const deleted = await pool.query("select target_id from admin_audit where target_id=any($1::uuid[]) and action='media.deleted'", [ids]);
  assert.deepEqual(deleted.rows.map(row => row.target_id).sort(), [...ids].sort());
});
