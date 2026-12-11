"use client";
import { EscapeGame } from "../escape/Game";
import { attic } from "../escape/levels/attic";
import { atticArt } from "../escape/levels/attic-art";

export default function Client() {
  return <EscapeGame L={attic} art={atticArt} />;
}
