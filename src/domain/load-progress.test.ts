import { describe, it, expect } from "vitest";
import { DownloadMeter, describeProgress, type LoadProgress } from "./load-progress";

describe("DownloadMeter", () => {
  it("adds up the files and keeps the total while every size is known", () => {
    const meter = new DownloadMeter([100, 300]);
    expect(meter.add(50)).toEqual({
      phase: "downloading",
      receivedBytes: 50,
      totalBytes: 400,
    });
    expect(meter.add(350)).toEqual({
      phase: "downloading",
      receivedBytes: 400,
      totalBytes: 400,
    });
  });

  it("has no total as soon as one size is unknown", () => {
    expect(new DownloadMeter([100, null, 300]).add(10)).toMatchObject({
      totalBytes: null,
    });
  });

  it("drops the total when more bytes arrive than announced", () => {
    const meter = new DownloadMeter([100]);
    expect(meter.add(100)).toMatchObject({ totalBytes: 100 });
    expect(meter.add(1)).toMatchObject({ receivedBytes: 101, totalBytes: null });
  });
});

describe("describeProgress", () => {
  it.each<[LoadProgress, string, number | null]>([
    [{ phase: "connecting" }, "Conectando…", 0],
    [
      { phase: "downloading", receivedBytes: 1, totalBytes: 1000 },
      "Descargando: 0 %",
      0.001,
    ],
    // Rounded down: 99.9% is not finished.
    [
      { phase: "downloading", receivedBytes: 999, totalBytes: 1000 },
      "Descargando: 99 %",
      0.999,
    ],
    [
      { phase: "downloading", receivedBytes: 8_740_000, totalBytes: null },
      "Descargados 8,7 MB",
      null,
    ],
    [
      { phase: "downloading", receivedBytes: 0, totalBytes: 0 },
      "Descargados 0,0 MB",
      null,
    ],
    [{ phase: "starting" }, "Preparando el detector…", 1],
  ])("%j", (progress, text, fraction) => {
    expect(describeProgress(progress)).toEqual({ text, fraction });
  });
});
