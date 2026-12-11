"use client";
import { EscapeGame } from "../escape/Game";
import { washitsu } from "../escape/levels/washitsu";
import { washitsuArt } from "../escape/levels/washitsu-art";

export default function Client() {
  return <EscapeGame L={washitsu} art={washitsuArt} />;
}
