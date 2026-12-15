# STEP assembly to flat DXFs

Run from the Anvil repository root with Node 24. This local command uses Anvil's JavaScript reader and Insert Bends. It needs no desktop installation, web server, network access or packages. Use an existing local parent directory and a **new folder name** for every run. On the shop PC, use ordinary files on C: outside linked and synchronized folders.

## A single material

```powershell
node anvil/headless/step-batch.js --out Job01 --steel --marks bracket.step panel.stp
node anvil/headless/step-batch.js --out Job02 --k 0.42 --material "Example stock" --units mm frame.step
```

The first example applies the shop steel MIB formula to every supported bend. Use it only when the entire job is steel and this allowance is appropriate. The K-factor in the second command is an example. Confirm actual tooling and stock before using a value. STEP material names and filenames are never used to guess the stock or the bend method.

- By default the DXF contains only OUTLINE and HOLES. Add --marks to include BEND_UP and BEND_DOWN as separate marking layers. Never cut those marks.
- --units auto preserves inch STEP documents and otherwise uses mm. Pass --units mm or --units in to convert. The output unit is shown per part.
- --timeout 120 limits an import and each individual body to 120 seconds each. An overdue calculation is stopped and the next body runs on a fresh worker. Increasing it does not resolve missing geometry.
- Read index.html after the job. Exit code 0 indicates the command completed with no holds, 1 indicates at least one hold, and 2 indicates a job or output error. Discard incomplete folders after an output error. A completed job still requires drawing and tooling review.

## Mixed stock, uncertain material or selective export

```powershell
node anvil/headless/step-batch.js --inspect --units mm --out Inventory frame.step
# Edit Inventory/plan.json locally, then run
node anvil/headless/step-batch.js --plan Inventory/plan.json --units mm --marks --out Flats frame.step
```

Inspection measures candidate bodies and writes no DXFs. Review index.html for items requiring manual handling. In plan.json each recognized product starts with method "hold". Change only material, method and k for items to develop.

| Material entry | Method | k |
|---|---|---|
| Steel grade confirmed for MIB | "steel" | null |
| Other confirmed material | "k" | A number from 0 through 1 |
| Undecided or do not export | "hold" | null |

Material is a text label supplied by the operator. No metallurgical properties are inferred. Specifying "steel" selects the formula even if the label says something different. Keep the input filenames and output units the same. A plan binds each entry to source SHA-256, product and body identity, units and quantity. A revision requires a fresh inspection. Thickness and the sorted list of inside radii must match measurements within 0.0001 mm. Changing a value in the plan cannot change the model geometry.

## Output and checks

Each successful body gets one R2000 DXF and a grayscale SVG drawn from the DXF, with quantities in its filename. The ordinal ID disambiguates identical names. Assemblies count paths through the STEP product structure, including repeated subassemblies. Separate body definitions and separate input files remain separate, even if they look alike. A part with multiple solids gets a row for each body.

- parts.csv lists each body, quantity, unit, width, height, internal profiles, net area, cut length and any hold reason. Dimensions and metrics are per piece.
- materials.csv totals developed pieces, area and cut length by stock label, unit and measured thickness. Excludes marking, kerf, lead-ins, nesting waste and held items.
- bends.csv lists measured inside radius, sweep from flat, allowance, outside setback, two deduction conventions, center marks relative to DXF origin and the fixed point in source model coordinates expressed in the output unit. The selected side determines UP and DOWN. Verify it against the print.
- job.json preserves the input fingerprints, timing, counts, source identity, measured geometry, choices and reasons for holds. The report does not contain STEP solids.

For ordinary steel bends the allowance is (0.71 × thickness + 1.57 × inside radius) × sweep / 90. K-factor mode uses sweep in radians × (inside radius + K × thickness). The mold-line setback per side is (inside radius + thickness) × tan(sweep / 2). Deduction equals twice the setback minus allowance. Above 90° the separate Anvil deduction uses an outside tangency dimension instead of a virtual sharp. Deductions are reported for calculation review. The blank uses tangent lengths and allowance.

The automatic path picks a point inside a large triangle on the largest face, measures thickness, checks shell connectivity, checks cylindrical spans and requires measured bend radii. It compares openings with source mesh topology, rejects crossing profiles, and compares developed polygon area with volume corrected for allowance (0.25% screening threshold). It reads the DXF back to check units, profile closure and count, mark positions, extents and layer types. Areas and cutting lengths are integrated from exported entities.

## Boundaries

This is a review tool. Passing these checks cannot establish design intent, correct tooling, fit-up or manufacturability. Sharp corners requiring a guessed radius, hems, special forms, unsupported rolls, some mitres, stepped stock and ambiguous meshes can be held. A warning from the file reader holds the entire affected input. This conservative choice avoids treating an incomplete assembly as a complete cut list. Inspection is preliminary. A part can still be held during development.

A uniform machined plate can resemble sheet. A feature that was removed before the STEP was written cannot be recovered. Check reliefs, small slots, hole centers, bend clearance, handedness and formed areas against a known drawing. No application UI changes are required.

## Tests

Run in a local working copy. Supply a local existing output parent for the test artifacts.

```powershell
node anvil/headless/step-test.js .
node anvil/headless/step-sweep.js 0 32 anvil trials.jsonl
```

The deterministic sweep accepts a starting ID, number of designs, writer (anvil, occt or nurbs) and a fresh log path. The latter two writers use the installed, hash-checked WebAssembly OpenCascade engine. Replay a row with its ID, count 1 and the same writer. Each trial checks width, developed length, thickness, radii, allowance, bend and hole counts, hole radii and pairwise spacing. Its 0.002 mm comparison limit is a synthetic regression threshold, not a shop tolerance.
