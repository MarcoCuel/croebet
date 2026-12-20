import test from 'node:test';
import assert from 'node:assert/strict';
import { loveSpeech } from '../features/games/love-letter/speech.ts';
const view = (mode='modern') => ({mode,round:1,turn:0,inspection:null,log:[],players:[{name:'Ana',out:false,discard:[]},{name:'Beto',out:false,discard:[]}]});
const played = (before,card,target,guess) => ({...structuredClone(before),log:[...before.log,`Ana jogou ${card}${target===undefined?'':` em Beto`}${guess===undefined?'':` (palpite: ${guess})`}.`]});
test('Guarda usa somente palpite e eliminação públicos para declarar e responder',()=>{
 const old=view(),wrong=played(old,1,1,9);
 assert.deepEqual(loveSpeech(old,wrong),[{seat:0,text:'Você é a Princesa!'},{seat:1,text:'Não sou a Princesa.'}]);
 wrong.players[1].out=true;
 assert.deepEqual(loveSpeech(old,wrong)[1],{seat:1,text:'Acertou!'});
 assert.equal(loveSpeech(old,played(old,1,1,3))[0].text,'Você é o Barão!');
});
test('Barão não anuncia resultado durante inspeção privada e só usa eliminação confirmada',()=>{
 const old=view(),inspection=played(old,3,1);
 inspection.inspection={kind:'baron',actor:0,target:1,cards:[{seat:0,value:9},{seat:1,value:3}]};
 assert.deepEqual(loveSpeech(old,inspection),[{seat:0,text:'Vamos comparar.'}]);
 const resolved=structuredClone(inspection);resolved.inspection=null;resolved.players[1].out=true;
 assert.deepEqual(loveSpeech(inspection,resolved),[{seat:0,text:'Venci!'},{seat:1,text:'Perdi!'}]);
 resolved.players[1].out=false;
 assert.ok(loveSpeech(inspection,resolved).every(line=>line.text==='Empatamos!'));
 const publicInspection=structuredClone(inspection);publicInspection.inspection.cards.forEach(card=>card.value=null);
 assert.deepEqual(loveSpeech(publicInspection,resolved),loveSpeech(inspection,resolved));
});
for(const mode of ['classic','modern'])test(`textos aprovados e ações silenciosas em ${mode}`,()=>{
 const old=view(mode),king=7,princess=9,countess=8;
 assert.equal(loveSpeech(old,played(old,2,1))[0].text,'Vou olhar sua carta.');
 assert.equal(loveSpeech(old,played(old,4))[0].text,'Estou protegido.');
 assert.equal(loveSpeech(old,played(old,5,1))[0].text,'Descarte sua carta e compre outra.');
 assert.deepEqual(loveSpeech(old,played(old,king,1)),[{seat:0,text:'Vamos trocar de cartas.'}]);
 assert.equal(loveSpeech(old,played(old,princess))[0].text,'Estou fora!');
 assert.deepEqual(loveSpeech(old,played(old,countess)),[]);
 if(mode==='modern'){assert.deepEqual(loveSpeech(old,played(old,0)),[]);assert.deepEqual(loveSpeech(old,played(old,6)),[]);}
 const forced=played(old,5,1);forced.players[1].out=true;forced.players[1].discard=[princess];
 assert.deepEqual(loveSpeech(old,forced)[1],{seat:1,text:'Estou fora!'});
});
test('Príncipe distingue a própria carta da carta de outro jogador',()=>{
 const old=view(),self=played(old,5,0);
 self.log=['Ana jogou 5 em Ana.'];
 assert.deepEqual(loveSpeech(old,self),[{seat:0,text:'Vou descartar minha carta e comprar outra.'}]);
 self.players[0].out=true;self.players[0].discard=[5,9];
 assert.deepEqual(loveSpeech(old,self),[{seat:0,text:'Vou descartar minha carta e comprar outra.'},{seat:0,text:'Estou fora!'}]);
});
test('entrada histórica, rodada diferente e palpites sem alvo válido não inventam resposta',()=>{
 const old=view(),next=played(old,1,1,9);
 assert.deepEqual(loveSpeech(next,next),[]);
 assert.deepEqual(loveSpeech(old,{...next,round:2}),[]);
 next.players[1].name='Ana';
 assert.equal(loveSpeech(old,next).length,1);
});
