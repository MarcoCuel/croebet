"use client";
import type {GameId} from "@croebet/shared";
import type {GamePresentation} from "./game-module";
import {presentation as flip7} from "./flip7/module";
import {presentation as cacheta} from "./cacheta/module";
import {presentation as sextou} from "./sextou/module";
import {presentation as solo} from "./solo/module";
import {presentation as loveLetter} from "./love-letter/module";
import {presentation as spyfall} from "./spyfall/table";
import {presentation as codenames} from "./codenames/module";
import {presentation as social} from "./social/module";
import {presentation as adedonha} from "./adedonha/module";
import {presentation as hexisland} from "./hexisland/presentation";

export const gamePresentations:Record<GameId,GamePresentation>={
  flip7, cacheta, sextou, codenames, "love-letter":loveLetter, solo, spyfall, hexisland, adedonha,
  skull: social, coup: social, dixit: social, "secret-hitler": social,
};
