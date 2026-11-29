// An extension whose apply throws: refused, naming the extension.
export default {
  name: "throwing",
  version: "1.0.0",
  extends: { preset: "shadcn", version: "1.1.0" },
  apply() {
    throw new Error("boom");
  },
};
