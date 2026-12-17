import { validateShelfData } from "../js/health.js";

const report = validateShelfData();
if (!report.ok) {
  for (const error of report.errors) console.error(error);
  console.error(`Shelfwise data check failed (${report.errors.length}).`);
  process.exit(1);
}
console.log(`Shelfwise data ok (${report.checked} checks).`);
