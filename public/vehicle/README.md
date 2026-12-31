# T-Wrap 1.6.0 vehicle models and attribution

The Highland and Cybertruck assets below use the [Creative Commons Attribution 4.0 International license](https://creativecommons.org/licenses/by/4.0/). The original credits and earlier adaptation notes are preserved in [CREDITS.md](CREDITS.md), [manifest.json](manifest.json) and [CREDITS-TRUCK.md](CREDITS-TRUCK.md). Paths to source files and tooling in those original notes refer to the upstream repositories.

- **2024 Tesla Model 3** by [RBLXSupercars](https://sketchfab.com/RBLXSupercars), credited upload by [brandonleong28](https://sketchfab.com/3d-models/tesla-model-3-2024-36c52f3f89f6439c90310f14e8ff33f2). [Original listing in asset metadata](https://sketchfab.com/3d-models/2024-tesla-model-3-fd22be415215453693d67e33aa7812d0). GLB and PNG textures from [Tesla Studio, highland](https://github.com/aditano/tesla-studio/tree/main/public/models/highland), GLB Git blob e5e90e9bad6eaaae46181f0fc0c2998c6377e85a.
- **Tesla Cybertruck 2025** by [Nieve5677](https://sketchfab.com/niev). [Original listing](https://sketchfab.com/3d-models/tesla-cybertruck-2025-0fe4980c8cbc441382bfb7d4cf9f092e). GLB from [Tesla Studio, cybertruck-import](https://github.com/aditano/tesla-studio/tree/main/public/models/cybertruck-import), renamed to truck.glb, Git blob df1f0ee9c0f0e13d7a6263b173003a2cd9ee39d0.

T-Wrap applies new panel segmentation, UV projections, studio lighting, materials, axis transforms, and proportional changes at runtime. It omits three detached objects from the Cybertruck scene. Both 2024+ Model 3 variants use the Highland base mesh. The Performance version also changes bumper geometry, spoiler, wheels and brakes. Each variant uses its own template.

The desktop loader also supports optional self-contained local GLBs with a dedicated second UV set. Those files are not bundled. Both paths adjust wheelbase, overhangs, body height and surface normals before raycasting and projection.

Additional assets and modifications are documented in [Model 3 classic](CLASSIC.md), [Model Y variants](Y.md) and [Model S and Model X](SX.md). These notices include attribution, sources and the applicable CC BY 4.0 or MIT license.

The 3D editor uses the nearest visible painted surface for selection and placement. For layers with automatic stitching enabled, the editor also uses the mesh to map artwork across adjacent panels before exporting. It extends nearby samples into uncovered areas. The selected official 2D template supplies the final PNG mask. Body fits and seam placement are approximate. Check the result in the vehicle. Neither Tesla nor the artists endorse this application.
