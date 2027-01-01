import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";

const files = ["Daymark-2027-Setup-x64.exe", "Daymark-2027-Windows-x64.zip"];
const lines = [];
for (const name of files) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(new URL("./dist/" + name, import.meta.url))) {
    hash.update(chunk);
  }
  lines.push(hash.digest("hex") + "  " + name);
}
await writeFile(new URL("./dist/SHA256SUMS.txt", import.meta.url), lines.join("\n") + "\n");
console.log(lines.join("\n"));
