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

describe("eventMapOf", () => {
  it("the event's map link first, else its name and address", async () => {
    const { eventMapOf } = await import("./maps");
    expect(eventMapOf({ map_url: " https://maps.app.goo.gl/x ", venue_name: "Jardim", venue_address: "Maputo" })).toBe("https://maps.app.goo.gl/x");
    expect(eventMapOf({ map_url: null, venue_name: "Jardim Tunduru", venue_address: " Maputo " })).toBe("Jardim Tunduru, Maputo");
    expect(eventMapOf({ map_url: "", venue_name: null, venue_address: null })).toBe("");
  });
});
