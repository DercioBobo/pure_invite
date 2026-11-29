import { describe, expect, it } from "vitest";
import { waMessage, waNumber, waUrl } from "./whatsapp";

describe("WhatsApp links", () => {
  it("numbers: Mozambican mobiles get 258; + and 00 keep their country", () => {
    expect(waNumber("84 123 4567")).toBe("258841234567");
    expect(waNumber("+258 84 123 4567")).toBe("258841234567");
    expect(waNumber("258841234567")).toBe("258841234567");
    expect(waNumber("00351 912 345 678")).toBe("351912345678");
    expect(waNumber("+27 82 123 4567")).toBe("27821234567");
    expect(waNumber("12 34")).toBe("");
    expect(waNumber("")).toBe("");
  });

  it("the message takes the guest's values", () => {
    expect(waMessage("Olá! Confirmo a presença de {Nome}, mesa {Mesa}.", { Nome: "Ana Machava", Mesa: "4" })).toBe(
      "Olá! Confirmo a presença de Ana Machava, mesa 4.",
    );
    expect(waMessage("Olá! Confirmo a presença de {Nome}.", null)).toBe("Olá! Confirmo a presença de.");
    expect(waMessage("Olá {Nome} !", { Nome: " Rui " })).toBe("Olá Rui!");
  });

  it("builds the wa.me link, or nothing without a number", () => {
    expect(waUrl({ phone: "84 123 4567", message: "Olá! Sou {Nome}." }, { Nome: "Ana" })).toBe(
      "https://wa.me/258841234567?text=Ol%C3%A1!%20Sou%20Ana.",
    );
    expect(waUrl({ phone: "84 123 4567", message: "" }, null)).toBe("https://wa.me/258841234567");
    expect(waUrl({ phone: "", message: "Olá" }, null)).toBe("");
  });
});
