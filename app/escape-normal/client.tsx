"use client";
import { EscapeGame } from "../escape/Game";
import { normal } from "../escape/levels/normal";
import { normalArt } from "../escape/levels/normal-art";

export default function Client() {
  return <EscapeGame L={normal} art={normalArt} />;
}
