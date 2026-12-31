# Model S and Model X assets

The three adapted files below are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The inputs come from [Garage for Tesla at revision 3be6a6e](https://github.com/diogopires21-alt/garage-for-tesla/tree/3be6a6e16e2142677937f4c6f6c64712ba851ed4).
See its [third-party credits and modification history](https://github.com/diogopires21-alt/garage-for-tesla/blob/3be6a6e16e2142677937f4c6f6c64712ba851ed4/third-party/README.md).

- **models-2021.glb** and **models-2025-plaid.glb** derive from [Tesla Model S Plaid](https://sketchfab.com/3d-models/tesla-model-s-plaid-9de8855fae324e6cbbb83c9b5288c961) by Lals (ValentunW).
  Garage for Tesla grouped materials, made the glass transparent and smoothed paint normals in `src/models_palladium.glb`, Git blob `3e85ff6daa3866e1ac9dcc97b49dfda7dc50d3de`.
  T-Wrap fitted each version to its own wrap layout. The 2025 Plaid adaptation reshapes the lower front splitter, side intakes, rear arches and diffuser and changes the wheel and brake finishes.
- **modelx-2021.glb** derives from [TESLA MODEL X (Part 1)](https://sketchfab.com/3d-models/tesla-model-x-part-1-b69c8d8f607e4822b93eaf277bd36588) by Number1FanGuy98.
  Garage for Tesla added materials and colours, removed hidden duplicate faces and simplified the mesh in `src/modelx_classic.glb`, Git blob `7976f2c09500c06be6d495801f856f01d5bf6577`.
  T-Wrap adapted the earlier body to approximate the 2021+ appearance by reshaping the lower bumpers and corner inlets, darkening the trim, repositioning the mirror mount and fitting new panel UVs.

Garage for Tesla rotated and compressed the assets and adjusted material assignments.
T-Wrap normalised the geometry to metres, separated the painted panels, fitted UVs to each public wrap template, adjusted glass, lights and finishes and recompressed the meshes with meshopt.
The updated Plaid and X meshes replace the lower front shell and include inset ducts, grille walls and lips. Plaid has a separate rear diffuser and spoiler. X adds subdivided body panels and glass, revised lower lights and dark hatch trim. The standard S omits the Plaid spoiler.
These are independent visual approximations. Verify seams on the vehicle.
