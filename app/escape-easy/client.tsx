"use client";
import { EscapeGame } from "../escape/Game";
import { easy } from "../escape/levels/easy";
import { easyArt } from "../escape/levels/easy-art";

export default function Client() {
  return <EscapeGame L={easy} art={easyArt} />;
}
