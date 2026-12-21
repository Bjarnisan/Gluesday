# Faint attach effects tuning state (21 Dec, round 5): DONE

Final constants in render/shaders/piece.ts:
- u_gCurl: slope 0.8 -> 4.0, cap 0.45 -> 1.5, lift 0.9 -> 5.0
- u_sheetBow: slope 0.7 -> 2.8, cap 0.3 -> 0.8, lift 0.7 -> 2.8
Nothing else changed. Temporary look hook removed from glue/glueMap.ts. G1 identity re-recorded.
