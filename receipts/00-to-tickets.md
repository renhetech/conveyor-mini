---
phase: to-tickets
status: ok
waiting_on_you: false
tickets:
  - { id: "01", title: "Scaffold, Vite, TS & Vitest setup", blocked_by: [] }
  - { id: "02", title: "Deterministic simulation kernel (7 machines + backpressure)", blocked_by: ["01"] }
  - { id: "03", title: "Six progressive levels, solvability proof & blueprint codec", blocked_by: ["02"] }
  - { id: "04", title: "Archival drafting Canvas 2D renderer & dual theme", blocked_by: ["02", "03"] }
  - { id: "05", title: "Procedural Web Audio clockwork sound engine", blocked_by: ["02"] }
  - { id: "06", title: "Drafting instrument HUD, input controller & persistence", blocked_by: ["04", "05"] }
  - { id: "07", title: "PWA manifest, offline icon & service worker", blocked_by: ["06"] }
---

# Receipt: to-tickets

- Sliced spec into 7 independent vertical/layered tickets with explicit blocking edges.
- Notice tickets `03` & `05` can run in parallel after `02`!
