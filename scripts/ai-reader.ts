/**
 * The plan-reading AI's reader on its own — online, a Render background worker (render.yaml "builderstation-ai"), so
 * reading a sheet (about 1.2 GB at its peak) never takes memory from the website. The web service has AI_READER=off;
 * it still asks for readings and hands them to the takeoff page. Same database and file storage as the website.
 *   npm run ai:reader            (this computer: with the dev server's own reader off, or alongside it — they share
 *                                 the line safely, each sheet is taken once)
 */
import { startAiReader } from "../src/lib/ai-read/queue";

console.info("[ai-read] reader started");
startAiReader();
// (The reader's timer doesn't keep a program open by itself — inside the website it doesn't need to.)
setInterval(() => {}, 60_000);
