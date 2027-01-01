import "server-only";
import type {GameId} from "@croebet/shared";
import {getInitialMatches,type InitialMatches} from "./server-matches";

export const gameServerLoaders:Record<GameId,(code:string|undefined)=>Promise<InitialMatches>>={
 adedonha:code=>getInitialMatches(code,"adedonha"),
 codenames:code=>getInitialMatches(code,"codenames"),
 hexisland:code=>getInitialMatches(code,"hexisland"),
 cacheta:code=>getInitialMatches(code,"cacheta"),
 sextou:code=>getInitialMatches(code,"sextou"),
 solo:code=>getInitialMatches(code,"solo"),
 flip7:code=>getInitialMatches(code,"flip7"),
 "love-letter":code=>getInitialMatches(code,"love-letter"),
 spyfall:code=>getInitialMatches(code,"spyfall"),
 skull:code=>getInitialMatches(code,"skull"),
 coup:code=>getInitialMatches(code,"coup"),
 dixit:code=>getInitialMatches(code,"dixit"),
 "secret-hitler":code=>getInitialMatches(code,"secret-hitler"),
};
