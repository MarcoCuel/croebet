import type { GameView } from "@croebet/shared/hexisland";
import type { Skin } from "../skins/types";
import type { Interaction } from "../ui/interaction";

export type BoardRendererProps = {
  view: GameView;
  skin: Skin;
  interaction: Interaction;
  onPick: (id: string) => void;
};
