"use client";
import {getGameDefinition} from "@croebet/shared";
import { gameUrl } from "./game-url";
import {useRouter,useSearchParams} from "next/navigation";
import {useSession} from "@/features/auth/session-context";
import {Switch} from "@/components/ui/switch";
export function GameModeSwitch({slug,moduleId,development=false}:{slug:string;moduleId?:string;development?:boolean}){
 const {permissions}=useSession(),router=useRouter(),query=useSearchParams();
 const definition=getGameDefinition(moduleId ?? slug);
 if(!permissions.canTestGames || !definition)return null;
 const developmentOnly=definition.developmentOnly;
 return <div className="flex shrink-0 justify-end"><label className="absolute top-4 right-4 bg-black/24 whitespace-nowrap flex items-center gap-2 text-sm backdrop-blur-md p-2 pl-3 rounded-xl">Modo dev<Switch checked={developmentOnly || development || query.get("teste")==="1"} disabled={developmentOnly} onCheckedChange={checked=>router.push(gameUrl(slug,{development:checked}))}/></label></div>;
}
