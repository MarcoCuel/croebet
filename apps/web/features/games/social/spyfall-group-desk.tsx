"use client";

import { useEffect, useRef, useState } from "react";
import { localIdentitySchema, type SocialView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { managementRequest } from "@/features/admin/management-api";
import { SpyfallDesk } from "./spyfall-desk";
import type { GameTableProps } from "../game-module";

export function SpyfallGroupDesk({state,code,busy,play}:{state:SocialView;code:string;busy:boolean;play:GameTableProps["play"]}) {
  const controls=state.investigation!.localControls!;
  const [selected,setSelected]=useState(controls[0]?.seat ?? 0);
  const [card,setCard]=useState<number|null>(null);
  const [notes,setNotes]=useState<string[]>([]);
  const [used,setUsed]=useState<number[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  function close() { request.current++; setCard(null);setNotes([]);setLoading(false);setError(""); }
  useEffect(()=>{
    const counter=request;
    const hide=()=>{request.current++;setCard(null);setNotes([]);setLoading(false);};
    document.addEventListener("visibilitychange",hide);window.addEventListener("blur",hide);
    return ()=>{ counter.current++; document.removeEventListener("visibilitychange",hide);window.removeEventListener("blur",hide); };
  },[]);
  const current=controls.find(c=>c.seat===selected) ?? controls[0];
  async function reveal() {
    if(card===null || loading)return;
    const token=++request.current, seat=card;
    setLoading(true);setError("");setUsed(value=>value.includes(seat)?value:[...value,seat]);
    try {
      const reply=await managementRequest(`/matches/${code}/local-identity`,localIdentitySchema,"POST",{seat,round:state.round});
      if(request.current===token)setNotes(reply.notes);
    } catch(e) {if(request.current===token)setError(e instanceof Error?e.message:"Não foi possível consultar a carta.");}
    finally {if(request.current===token)setLoading(false);}
  }
  return <>
    <Card className="grid gap-3"><h2 className="font-semibold">Pessoas neste aparelho</h2><p className="text-sm text-muted">Cada pessoa pode revelar sua carta uma vez nesta rodada. Depois de fechar, a carta fica indisponível até a próxima rodada.</p>
      <div className="flex flex-wrap gap-2">{controls.map(control=><Button key={control.seat} variant="secondary" disabled={!control.available || used.includes(control.seat)} onClick={()=>{setCard(control.seat);setNotes([]);setError("");}}>{state.players[control.seat].name} · {control.available && !used.includes(control.seat)?"Consultar carta":"Carta consultada"}</Button>)}</div>
      <label className="grid gap-2 text-sm">Quem está usando os controles?<Select aria-label="Pessoa neste aparelho" value={current?.seat ?? ""} onChange={event=>setSelected(Number(event.target.value))}>{controls.map(control=><option value={control.seat} key={control.seat}>{state.players[control.seat].name}</option>)}</Select></label>
    </Card>
    <SpyfallDesk key={current?.seat} sharedDevice state={{...state,notes:[],choices:current?.choices ?? []}} seat={current?.seat} busy={busy} play={play}/>
    <Dialog open={card!==null} onOpenChange={open=>{if(!open)close();}}><DialogContent aria-describedby={undefined}><DialogTitle>Carta de {card===null?"":state.players[card].name}</DialogTitle>
      {notes.length ? notes.map((note,index)=><p key={index}>{note}</p>) : <p className="text-sm text-muted">Confirme que o aparelho está com a pessoa indicada. A consulta é consumida ao solicitar a carta, mesmo se a conexão cair.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!notes.length && <Button loading={loading} disabled={loading || (card!==null && used.includes(card))} onClick={()=>void reveal()}>Revelar minha carta</Button>}
      <Button variant="secondary" onClick={close}>Esconder e devolver</Button>
    </DialogContent></Dialog>
  </>;
}
