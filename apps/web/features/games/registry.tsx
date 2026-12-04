"use client";
import type {GameId} from "@croebet/shared";
import type {GamePresentation} from "./game-module";
import {presentation as flip7} from "./flip7/module";
import {presentation as solo} from "./solo/module";
import {presentation as loveLetter} from "./love-letter/module";
import {presentation as legacySpyfall} from "./spyfall/module";
import {presentation as codenames} from "./codenames/module";
import {presentation as social} from "./social/module";

export const gamePresentations:Record<GameId,GamePresentation>={
  flip7, codenames, "love-letter":loveLetter, solo,
  spyfall: {
    ...social,
    Table: props => props.room.rulesVersion === 1 ? <legacySpyfall.Table {...props} /> : <social.Table {...props} />,
    result: room => room.rulesVersion === 1 ? legacySpyfall.result(room) : social.result(room),
  },
  coup: social, dixit: social, "secret-hitler": social,
};
