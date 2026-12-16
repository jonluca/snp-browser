import sample from "./sample.txt?raw";

/** Both files go through the ordinary importer. The second export deliberately
 * overlaps imperfectly to demonstrate missing markers and conflicting calls. */
export function createDemoFile(second = false): File {
  const text = second
    ? sample
        .replace(/^rs12203592\s.+\n/m, "")
        .replace(/^rs713598 .+$/m, "rs713598 7 141673345 GG")
        .trimEnd() + "\nrs1801133 1 11856378 AG\nrs1815739 11 66328095 CT\n"
    : sample;
  return new File([text], second ? "Second synthetic sample.txt" : "Synthetic sample.txt", { type: "text/plain" });
}
