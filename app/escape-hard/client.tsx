"use client";
import { EscapeGame } from "../escape/Game";
import { hard } from "../escape/levels/hard";
import { hardArt } from "../escape/levels/hard-art";

export default function Client() {
  return <EscapeGame L={hard} art={hardArt} />;
}
