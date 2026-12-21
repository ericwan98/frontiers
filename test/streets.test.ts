import { describe, expect, it } from "vitest";
import paris from "../src/maps/paris.json";
import data from "../src/maps/paris-streets.json";
import { normalize, packNames, packOrder, Streets, unpackNames, withinOneEdit, type StreetsData } from "../src/streets.ts";
import { chartScale } from "../src/streets-chart.ts";
import { isPark, PARIS_MONUMENTS, parsePathRings, planCity } from "../src/streets-3d-city.ts";

const streets = new Streets(data as StreetsData);
const found = (input: string) => {
  const answer = streets.match(input);
  return answer.kind === "found" ? answer.groups.map((g) => g.name).sort() : answer.kind;
};

describe("Paris streets", () => {
  it("has every named voie, inside the Paris map", () => {
    expect(data.voies.length).toBeGreaterThan(6000);
    expect(streets.groups.length).toBeGreaterThan(5000);
    expect(data.width).toBe(paris.width);
    expect(data.height).toBe(paris.height);
    expect(data.kmPerUnit).toBe(paris.kmPerUnit);
    for (const v of data.voies) {
      const [x0, y0, x1, y1] = v.b;
      expect(x0 >= 0 && y0 >= 0 && x1 <= data.width && y1 <= data.height, v.n).toBe(true);
      expect(v.m2, v.n).toBeGreaterThan(0);
    }
    // Paris has about 28 km² of public roads.
    expect(streets.totalM2 / 1e6).toBeGreaterThan(25);
    expect(streets.totalM2 / 1e6).toBeLessThan(30);
    // And about 1,600 km of them.
    expect(streets.totalMetres / 1000).toBeGreaterThan(1400);
    expect(streets.totalMetres / 1000).toBeLessThan(1800);
    expect(streets.groupOf("Rivoli")!.metres).toBe(3070);
  });

  it("normalizes accents, punctuation and saints", () => {
    expect(normalize("Saint-Germain-l'Auxerrois")).toBe("saint germain l auxerrois");
    expect(normalize("St Germain des Prés")).toBe("saint germain des pres");
    expect(normalize("Ste-Marthe")).toBe("sainte marthe");
    expect(normalize("Cœur")).toBe("coeur");
    expect(normalize("Deuxième D.B.")).toBe("deuxieme db");
  });

  it("forgives one letter", () => {
    expect(withinOneEdit("rivoli", "rivoli")).toBe(true);
    expect(withinOneEdit("rivoli", "rivili")).toBe(true);
    expect(withinOneEdit("rivoli", "rivol")).toBe(true);
    expect(withinOneEdit("rivoli", "rivolli")).toBe(true);
    expect(withinOneEdit("rivoli", "irvoli")).toBe(true);
    expect(withinOneEdit("rivoli", "rvioil")).toBe(false);
    expect(withinOneEdit("rivoli", "riv")).toBe(false);
  });

  it("finds a name with or without its type and article", () => {
    expect(found("rivoli")).toEqual(["Rivoli"]);
    expect(found("Rue de Rivoli")).toEqual(["Rivoli"]);
    expect(found("rue rivoli")).toEqual(["Rivoli"]);
    expect(found("de la paix")).toEqual(["Paix"]);
    expect(found("la fayette")).toEqual(["La Fayette"]);
    expect(found("st michel")).toEqual(["Saint-Michel"]);
    expect(found("champs elysees")).toEqual(["Champs Élysées"]);
  });

  it("finds every voie that shares the name", () => {
    const answer = streets.match("Bercy");
    expect(answer.kind).toBe("found");
    if (answer.kind !== "found") return;
    expect(answer.groups[0].voies.map((v) => v.n).sort()).toEqual([
      "allée de Bercy",
      "boulevard de Bercy",
      "pont de Bercy",
      "port de Bercy",
      "quai de Bercy",
      "rue de Bercy",
    ]);
  });

  it("forgives a typo only when one name is close", () => {
    const typo = streets.match("rivili");
    expect(typo).toMatchObject({ kind: "found", typo: true });
    expect(found("lafayette")).toEqual(["La Fayette"]);
    // Short names must be exact.
    expect(found("bak")).toBe("unknown");
    expect(found("xyzzyq")).toBe("unknown");
    expect(found("")).toBe("unknown");
  });

  it("keeps voies too narrow to draw, and drops empty duplicates", () => {
    expect(found("impasse ruffin")).toEqual(["Ruffin"]);
    expect(data.voies.filter((v) => v.n === "boulevard Périphérique")).toHaveLength(1);
  });

  it("never asks for coded voies", () => {
    expect(data.voies.some((v) => v.k.includes("/"))).toBe(false);
    expect(data.unnamed.length).toBeGreaterThan(0);
  });

  it("measures progress overall and per arrondissement", () => {
    const rivoli = streets.groupOf("Rivoli")!;
    const p = streets.progress([rivoli]);
    expect(p).toMatchObject({ names: 1, voies: 1, m2: rivoli.m2, metres: rivoli.metres });
    expect(p.arrondissements[0]).toBeGreaterThan(0);
    expect(p.arrondissements[3]).toBeGreaterThan(0);
    expect(p.arrondissements[10]).toBe(0);
    const all = streets.progress(streets.groups);
    expect(all.m2).toBe(streets.totalM2);
    for (const share of all.arrondissements) expect(share).toBeCloseTo(1, 6);
  });
});

describe("gaps between finds", () => {
  const g = (name: string) => streets.groupOf(name)!;

  it("are about 0 for streets that meet, and grow with the distance", () => {
    expect(streets.gap(g("Mouffetard"), g("Lacépède"))).toBeLessThan(20);
    expect(streets.gap(g("Lepic"), g("Abbesses"))).toBeLessThan(20);
    // Measured on the map: the rue Mouffetard ends about 1.4 km from the rue de Rivoli.
    expect(streets.gap(g("Mouffetard"), g("Rivoli"))).toBeGreaterThan(1000);
    expect(streets.gap(g("Mouffetard"), g("Rivoli"))).toBeLessThan(2000);
    expect(streets.gap(g("Rivoli"), g("Mouffetard"))).toBe(streets.gap(g("Mouffetard"), g("Rivoli")));
  });
});

describe("progress links", () => {
  const order = data.order;

  it("number every name once, so that bits don't move when names are added", () => {
    expect(new Set(order).size).toBe(order.length);
    const numbered = new Set(order);
    expect(data.voies.every((v) => numbered.has(v.k))).toBe(true);
  });

  it("round-trip found names in the order they were found", async () => {
    const found = order.filter((_, i) => i % 7 === 0).reverse();
    found.push(found.shift()!);
    const code = await packOrder(order, found);
    expect(code).toMatch(/^2[\w-]+$/);
    expect(await unpackNames(order, code)).toEqual(found);
    expect(await unpackNames(order, await packOrder(order, []))).toEqual([]);
  });

  it("leave out names that are not in the data", async () => {
    expect(await unpackNames(order, await packOrder(order, [order[9], "Rue Disparue", order[2]]))).toEqual([order[9], order[2]]);
  });

  it("still read codes made before new names were added", async () => {
    expect(await unpackNames([...order, "Rue Nouvelle"], await packOrder(order.slice(0, 100), [order[3]]))).toEqual([order[3]]);
    expect(await unpackNames([...order, "Rue Nouvelle"], await packNames(order.slice(0, 100), (n) => n === order[3]))).toEqual([order[3]]);
  });

  it("still read version 1 codes, which hold no order: names come in data order", async () => {
    const found = new Set(order.filter((_, i) => i % 7 === 0));
    const code = await packNames(order, (n) => found.has(n));
    expect(code).toMatch(/^1[\w-]+$/);
    expect(await unpackNames(order, code)).toEqual([...found]);
  });

  it("refuse broken codes", async () => {
    expect(await unpackNames(order, "3abc")).toBeNull();
    expect(await unpackNames(order, "2abc")).toBeNull();
    expect(await unpackNames(order, "1!!!")).toBeNull();
  });

  it("merge only what is new, once per name", () => {
    const fresh = streets.newFinds(["Rivoli"], ["Rivoli", "Bercy", "Bercy", "Gone Since", "Saint-Honoré"]);
    expect(fresh).toEqual(["Bercy", "Saint-Honoré"]);
  });
});

describe("faubourgs and portes", () => {
  it("are found with the name they are named after", () => {
    expect(found("saint-martin")).toEqual(["Faubourg Saint-Martin", "Saint-Martin"]);
    expect(found("rue saint martn")).toEqual(["Faubourg Saint-Martin", "Saint-Martin"]);
    expect(found("Montmartre")).toEqual(["Faubourg Montmartre", "Montmartre", "Porte de Montmartre"]);
    expect(found("orléans")).toContain("Porte d'Orléans");
  });

  it("are found alone by their full name", () => {
    expect(found("rue du faubourg saint-martin")).toEqual(["Faubourg Saint-Martin"]);
    // "Porte" is also a street type, as at the Halles: dropping it finds Clichy as well.
    expect(found("porte de clichy")).toEqual(["Clichy", "Porte de Clichy"]);
  });

  it("are found by the name alone when no other voie has it", () => {
    expect(found("champerret")).toEqual(["Porte de Champerret"]);
  });
});

describe("replay chart scale", () => {
  it("uses a square-root scale starting at 0 with balanced ticks across Paris distances", () => {
    // Typical run: mostly 100 m – 4.5 km with one 13 km outlier.
    const gaps = [...Array.from({ length: 40 }, (_, i) => i * 100), 13000];
    const trend = Array.from({ length: 41 }, (_, i) => Math.min(3500, i * 80));
    const scale = chartScale(gaps, trend, 3600);
    expect(scale.top).toBe(6000);
    expect(scale.clipped).toBe(true);
    expect(scale.ticks[0]).toBe(0);
    expect(scale.ticks.at(-1)).toBe(6000);
    // 0 -> 1 km gets substantial vertical room (~40%), not crushed like linear or overblown like log10.
    const span = scale.y(0) - scale.y(scale.top);
    const share1km = (scale.y(0) - scale.y(1000)) / span;
    expect(share1km).toBeGreaterThan(0.35);
    expect(share1km).toBeLessThan(0.5);
    // Adjacent ticks never crowd each other.
    for (let i = 1; i < scale.ticks.length; i++) {
      expect(scale.y(scale.ticks[i - 1]) - scale.y(scale.ticks[i])).toBeGreaterThanOrEqual(14);
    }
  });
});

describe("3D Paris city planner", () => {
  it("parses street rings and places flanking Haussmannian lots respecting the land mask", () => {
    const rivoli = streets.groupOf("Rivoli")!;
    const bastille = streets.groupOf("Bastille")!;
    const rings = parsePathRings(rivoli.voies[0].d);
    expect(rings.length).toBeGreaterThan(0);
    const plan = planCity([rivoli, bastille], data.width, data.height, (x, y) => ({
      land: x > 10 && x < data.width - 10 && y > 10 && y < data.height - 10,
      water: false,
      street: false,
    }));
    expect(plan.buildings.length).toBeGreaterThan(20);
    expect(plan.anchors).toHaveLength(2);
    // Bastille unlocks the July Column at findIndex 1; Rivoli unlocks Concorde/Louvre at findIndex 0.
    expect(plan.monumentUnlocks.get("bastille")).toBe(1);
    expect(plan.monumentUnlocks.get("louvre")).toBe(0);
    // No building lot may sit inside any monument's clear radius.
    const cx = data.width / 2;
    const cy = data.height / 2;
    for (const b of plan.buildings) {
      const mx = b.x + cx;
      const my = b.z + cy;
      for (const m of PARIS_MONUMENTS) {
        expect(Math.hypot(mx - m.x, my - m.y)).toBeGreaterThanOrEqual(m.clear - 1e-6);
      }
    }
  });

  it("identifies major Parisian parks and Bois for trees instead of blocks", () => {
    expect(isPark(80, 260)).toBe(true); // Bois de Boulogne
    expect(isPark(860, 400)).toBe(true); // Bois de Vincennes
    expect(isPark(461, 350)).toBe(true); // Jardin du Luxembourg
    expect(isPark(480, 240)).toBe(false); // Central Paris (Châtelet / Marais)
  });
});
