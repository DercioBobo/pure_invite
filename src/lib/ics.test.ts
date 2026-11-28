import { describe, expect, it } from "vitest";
import { buildIcs, icsEscape } from "./ics";
import { describeAnswer, rsvpError } from "./rsvp";

describe("calendar file", () => {
  const ics = buildIcs(
    {
      uid: "abc@pureinvite",
      title: "Casamento Ana & João, em Maputo; com festa",
      start: new Date("2027-03-14T14:00:00Z"),
      location: "Jardim Tunduru, Maputo",
      description: "Mapa: https://maps.app.goo.gl/x\nO seu convite: https://pureinvites.vercel.app/r/abc",
      url: "https://pureinvites.vercel.app/r/abc",
    },
    new Date("2026-11-28T10:00:00Z"),
  );

  it("is a valid VEVENT with CRLF line endings and UTC times (4 h by default)", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
    expect(ics).toContain("DTSTART:20270314T140000Z");
    expect(ics).toContain("DTEND:20270314T180000Z");
    expect(ics).toContain("DTSTAMP:20261128T100000Z");
  });

  it("escapes commas, semicolons and line breaks", () => {
    expect(ics).toContain("SUMMARY:Casamento Ana & João\\, em Maputo\\; com festa");
    expect(icsEscape("a\nb\\c")).toBe("a\\nb\\\\c");
  });
});

describe("RSVP wording", () => {
  it("describes answers in Portuguese", () => {
    expect(describeAnswer("yes", 0)).toBe("Vou");
    expect(describeAnswer("yes", 1)).toBe("Vou, com 1 acompanhante");
    expect(describeAnswer("yes", 2)).toBe("Vou, com 2 acompanhantes");
    expect(describeAnswer("no", 3)).toBe("Não vou");
    expect(describeAnswer("maybe", 0)).toBe("Talvez");
  });

  it("explains every database error", () => {
    for (const error of ["invalid_link", "closed", "too_many", "too_many_companions", "invalid_response", "server"]) {
      expect(rsvpError({ ok: false, error, max: 2 }).length).toBeGreaterThan(10);
    }
    expect(rsvpError({ ok: false, error: "too_many_companions", max: 1 })).toContain("1 acompanhante.");
  });
});
