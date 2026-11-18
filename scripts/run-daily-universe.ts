import { getRankedUniverse } from "../src/lib/snapshots";

async function main() {
  console.log(`Daily universe score starting at ${new Date().toISOString()}`);
  const ranked = await getRankedUniverse(true);
  if (!ranked.stocks.length) {
    throw new Error("Universe score returned no names.");
  }
  console.log(
    `Scored ${ranked.stocks.length} names at ${ranked.updatedAt ?? "unknown time"}`,
  );
}

main().catch((error) => {
  console.error("Daily universe score failed:", error);
  process.exit(1);
});
