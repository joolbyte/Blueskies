import { config } from "./config.ts";
import { openDatabase } from "./database.ts";
import { issueCode } from "./credentials.ts";

const database = openDatabase(config().dataDir);
try {
  const { purpose, code } = issueCode(database.db);
  console.log(
    purpose === "setup"
      ? "Create your owner account"
      : "Choose Forgot password on the sign-in screen",
  );
  console.log("One-time code (valid for 15 minutes)", code);
} finally {
  database.close();
}
