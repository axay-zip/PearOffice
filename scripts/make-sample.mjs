// Writes test-output/sample.docx for trying the app by hand.
import { mkdirSync, writeFileSync } from "node:fs";
import { createSampleDocx } from "./sample-docx.mjs";

mkdirSync("test-output", { recursive: true });
writeFileSync("test-output/sample.docx", createSampleDocx());
console.log("Created test-output/sample.docx");
