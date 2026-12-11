"use client";
import { EscapeGame } from "../escape/Game";
import { kids } from "../escape/levels/kids";
import { kidsArt } from "../escape/levels/kids-art";

export default function Client() {
  return <EscapeGame L={kids} art={kidsArt} />;
}
