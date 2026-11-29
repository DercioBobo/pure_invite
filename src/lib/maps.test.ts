import { describe, expect, it } from "vitest";
import { isLink, mapUrl } from "./maps";

describe("mapUrl", () => {
  it("keeps a pasted link, on https", () => {
    expect(mapUrl(" https://maps.app.goo.gl/AbC123 ")).toBe("https://maps.app.goo.gl/AbC123");
    expect(mapUrl("http://www.openstreetmap.org/#map=17/-25.97/32.57")).toBe("https://www.openstreetmap.org/#map=17/-25.97/32.57");
    expect(isLink("https://maps.app.goo.gl/x")).toBe(true);
  });

  it("searches an address on Google Maps", () => {
    expect(mapUrl("Jardim Tunduru, Maputo")).toBe("https://www.google.com/maps/search/?api=1&query=Jardim%20Tunduru%2C%20Maputo");
    expect(isLink("Jardim Tunduru")).toBe(false);
  });

  it("nothing written: no link", () => {
    expect(mapUrl("  ")).toBe("");
    expect(mapUrl(undefined)).toBe("");
  });
});
