// Det Pixi viser før noen sang er lastet. Topplinje, vinduer og resultat er HTML (screens/game/Hud.tsx).
import { Container, Text } from "pixi.js";
import { uiText } from "../uiText";
import { FONT_STACK, type Palette } from "./theme";

const txt = (size: number, fill: number): Text =>
  new Text({ text: "", style: { fontFamily: FONT_STACK, fontSize: size, fontWeight: "800", fill } });

export class IdleView {
  readonly root = new Container();
  private readonly title: Text;
  private readonly sub: Text;

  constructor(palette: Palette) {
    this.title = txt(96, palette.gold);
    this.sub = txt(30, palette.dim);
    this.title.text = uiText.venterTittel;
    this.sub.text = uiText.venterTekst;
    this.title.anchor.set(0.5);
    this.sub.anchor.set(0.5);
    this.root.addChild(this.title, this.sub);
  }

  resize(w: number, h: number): void {
    const s = Math.min(w / 1280, h / 720);
    this.title.style.fontSize = Math.round(96 * s);
    this.sub.style.fontSize = Math.round(30 * s);
    this.title.position.set(w / 2, h * 0.42);
    this.sub.position.set(w / 2, h * 0.42 + 90 * s);
  }
}
