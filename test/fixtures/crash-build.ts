/**
 * A fault for test/cli-output.test.ts: preloaded into the CLI, it replaces buildThemeBook with one
 * that throws a plain Error, as an engine defect would, so the test can see how the CLI reports it.
 */
import { mock } from "bun:test";
import * as books from "../../src/books";

mock.module("../../src/books", () => ({
  ...books,
  buildThemeBook: (): never => {
    throw new Error("injected engine defect");
  },
}));
