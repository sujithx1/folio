/*
 * Turns the drawings in assets/*.svg into the app icon and launch screen of the iOS app.
 *   bun run app:assets
 * Edit the SVGs, run this, then rebuild the app. The PNGs next to them are generated.
 */
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const sizes = {
  "icon-only": 1024,
  "icon-foreground": 1024,
  "icon-background": 1024,
  splash: 2732,
  "splash-dark": 2732,
} as const;

for (const [name, size] of Object.entries(sizes)) {
  await sharp(`assets/${name}.svg`, { density: 300 }).resize(size, size).png().toFile(`assets/${name}.png`);
  console.log(`assets/${name}.png  ${size}x${size}`);
}

execFileSync("bunx", ["capacitor-assets", "generate", "--ios"], { stdio: "inherit" });
