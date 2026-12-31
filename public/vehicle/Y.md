# Model Y assets

The local files contain independently prepared template UVs and metric geometry for
the five T-Wrap Model Y selections. They are third-party approximations. They do not
contain Tesla vehicle firmware or factory UVs.

Each UV layout follows its own 1024 × 1024 mask from
[Tesla Custom Wraps](https://github.com/teslamotors/custom-wraps/tree/86c7d31454caf0f20af6f6af105f577643f13bce).
The projections fit individual panel outlines, with separate constraints at the door
seams, beltline, sills and rear wheel openings. Tesla's *Vintage Stripes* example
was rendered to check alignment across the doors. The template and example images
cannot establish exact texel placement on a physical vehicle.

Source snapshot: [Garage for Tesla, v1.21.0](https://github.com/diogopires21-alt/garage-for-tesla/tree/3be6a6e16e2142677937f4c6f6c64712ba851ed4).
See the [credits at this revision](https://github.com/diogopires21-alt/garage-for-tesla/blob/3be6a6e16e2142677937f4c6f6c64712ba851ed4/README.md)
and the [third-party notice](https://github.com/diogopires21-alt/garage-for-tesla/blob/3be6a6e16e2142677937f4c6f6c64712ba851ed4/third-party/README.md).
Use this exact snapshot for provenance, as later releases use different models and terms.

* **modely.glb** derives from [Tesla Model Y 2021](https://sketchfab.com/3d-models/tesla-model-y-2021-c0a86cac582d4b33aba0fb1b1912d970)
  by **763468712**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Garage for Tesla repaired holes and normals, adapted glass, screen and materials,
  simplified, rotated and compressed the mesh (src/modely_classic.glb, Git blob b48a9f8029d8c096f769c95ad252f67f52f4e2bc).
  T-Wrap normalized the body, split panels, refined glass and fender shading,
  adapted the materials, and added template UVs.
* **modely-2025-base.glb**, **modely-2025-premium.glb**, **modely-2025-performance.glb** and
  **modely-l.glb** derive from the MIT-licensed Garage for Tesla 2025+ Model Y by
  **Diogo Pires** (src/modely_juniper.glb, Git blob 067c1841d916df4c760aa8f009eeadbf1d0bf388).
  T-Wrap prepared separate panel projections, wheel sets, lights and body treatments.
  Base uses a rebuilt fascia with split upper lights, a wide lower grille and a narrower rear light bar.
  Premium retains the original Juniper panel contours and separate lower lights.
  Performance has recessed corner ducts, a reshaped lower lip, rear side vents,
  a twin-bay diffuser and a deck spoiler. Model Y L has a longer wheelbase, a
  higher rear cabin, revised rear glazing, a separate spoiler and two-tone wheels.
  The panoramic glazing and window surfaces were subdivided, and the five
  variants use higher precision normals and meshopt compression.

## Garage for Tesla MIT notice

MIT License

Copyright (c) 2026 Diogo Pires

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
