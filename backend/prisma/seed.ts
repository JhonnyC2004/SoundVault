import { env } from "../src/config/env.js";
import { prisma } from "../src/db/prisma.js";
import { seedDemoCatalog } from "../src/services/demo-catalog-seeder.js";
import { LocalAudioStorage } from "../src/storage/local-audio-storage.js";

async function seed(): Promise<void> {
  await prisma.$connect();
  await seedDemoCatalog(
    prisma,
    new LocalAudioStorage(env.AUDIO_STORAGE_DIR),
  );
  console.info("Demo catalog seed completed.");
}

seed()
  .catch((error: unknown) => {
    console.error(JSON.stringify({
      event: "catalog_seed_failed",
      errorType: error instanceof Error ? error.name : "UnknownError",
    }));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
