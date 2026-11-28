import { describe, expect, it } from "vitest";
import { splitCommand } from "./commands";

describe("splitCommand", () => {
  it("separa un comando conosciuto dal resto del testo", () => {
    expect(splitCommand("/idea-validator app per dog sitter")).toEqual({ command: "/idea-validator", rest: " app per dog sitter" });
    expect(splitCommand("/ask che tempo fa?")).toEqual({ command: "/ask", rest: " che tempo fa?" });
  });

  it("riconosce il comando anche da solo o seguito da un a capo", () => {
    expect(splitCommand("/ask")).toEqual({ command: "/ask", rest: "" });
    expect(splitCommand("/ask\nriga due")).toEqual({ command: "/ask", rest: "\nriga due" });
  });

  it("lascia stare i comandi sconosciuti e le barre che non sono all'inizio", () => {
    expect(splitCommand("/shrug boh")).toBeNull();
    expect(splitCommand("/asking qualcosa")).toBeNull();
    expect(splitCommand("usa /ask per chiedere")).toBeNull();
    expect(splitCommand("/home/noah")).toBeNull();
  });
});
