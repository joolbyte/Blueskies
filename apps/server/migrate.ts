import { config } from "./config.ts";
import { openDatabase } from "./database.ts";
const { dataDir } = config();
try {
  openDatabase(dataDir).close();
  console.info("Database migrations applied.");
} catch {
  console.error(
    "Migration failed. Check BLUESKIES_DATA_DIR permissions, database and migrations folder.",
  );
  process.exitCode = 1;
}
