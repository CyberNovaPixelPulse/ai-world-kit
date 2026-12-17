import v from "gltf-validator";
import fs from "node:fs";
import assert from "node:assert/strict";
const check = (bytes) => v.validateBytes(new Uint8Array(bytes));
const data = fs.readFileSync(process.argv[2]),
  r = await check(data);
console.log(JSON.stringify(r.issues));
assert.equal(r.issues.numErrors, 0);
assert((await check(data.subarray(0, 16))).issues.numErrors > 0);
