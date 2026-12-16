# CHANGES-EMBER.md — Perfecting pass (fresh eyes)

Workspace copy of LuminaGameEngine (no `.git` in this copy; nothing was
committed, pushed, or re-based, and no remotes were touched). Every fix
below was reproduced against the pre-fix tree with a probe script
(31 checks: 28 defect reproductions + 2 controls; after fixes: 31/31 OK),
then pinned by a new committed test suite (see "Tests").

Scope respected: no redesign, no new features, no layout/content changes
beyond the dead-link path corrections in §25. Removals are disclosed in
§27. `export/bin/` files were re-synced from source (§26); the sample
exported game under `export/` is otherwise untouched.

## Fixes

### Core engine

1. **Camera zoom-at-cursor never moved the camera** (`engine/Camera.js`,
   `definirZoom`). The world point under the focus was captured *after*
   assigning the new zoom, so `x = mundoAntes.x - ponto.zoom` collapsed
   back to the old `x/y`. Fix: capture `telaParaMundo` before changing
   zoom (also removes the unused `fator`).

2. **Zero-size entities reload as 32×32** (`entidades/Entidade.js`,
   `desserializar`). `dados.largura || 32` turned a saved `0` (valid for
   container/controller entities — `Engine` culling special-cases
   0×0) into 32. Fix: `!== undefined` checks, same pattern already used
   for `opacidade`. Also copies `tags` (`[...tags]`) instead of aliasing
   the caller's array, and drops a duplicated `this.selecionado = false`.

3. **Negative delta time** (`engine/LoopJogo.js`). Only the upper clamp
   existed; a backwards clock jump produced `dt < 0` and reversed physics
   for a frame. Fix: clamp `dt < 0` to 0.

4. **Stuck keys after focus loss** (`engine/Engine.js`,
   `configurarInput`). If the window blurred while a key was held, the
   matching `keyup` was lost and `input.teclas[key]` stayed `true`
   forever. Fix: `blur` listener clearing `teclas`,
   `teclasPrecionadas`, `teclasLiberadas`.

5. **Runtime never synced `renderizador.camera`** (`js/Runtime.js`).
   Its custom `engine.renderizar` override applied the camera transform
   but left the plain `{x, y}` object on the renderer at 0,0, so
   Tilemap/Parallax/KillZone culling and offsets read a stale camera in
   the exported player. Fix: same sync `Engine.renderizar` already does
   (x/y/zoom/width/height). Also adds `export default Runtime` (class
   was previously unimportable; the export template only uses the
   `<script>` side effect, unchanged).

### Components

6. **Collision events fired script hooks twice**
   (`componentes/CollisionComponent.js`, `dispararEvento`). Two
   sequential `if`s both matched `ScriptComponent` (which exposes
   `onTriggerEnter` etc. as proxies), so user `onTriggerEnter`/
   `onCollisionEnter` ran twice per event. Fix: second branch is now
   `else if` (native components like Checkpoint/KillZone still fire
   exactly once — tested).

7. **UIComponent unbalanced canvas save/restore**
   (`componentes/UIComponent.js`, `renderizar`). `finally` called
   `ctx.restore()` unconditionally, but `ctx.save()` only happens in
   `screen` mode. In `world` mode the extra restore popped the caller's
   save — in practice `Entidade.renderizar`'s save, and then Entidade's
   own restore popped the Engine's camera transform mid-frame. Fix:
   restore only when saved.

8. **Double camera subtraction in world-space debug draws**
   (CheckpointComponent, KillZoneComponent respawn marker,
   ParticleEmitterComponent particles + splashes). All three renderers
   run under an already camera-transformed ctx (Engine, EditorPrincipal
   and Runtime all apply the transform first), but subtracted camera
   again, so markers drifted by `-camera` as the camera moved.
   KillZone's global line had already been fixed in-tree for the same
   reason; applied the same correction to the remaining spots.

9. **Tilemap silently disabled itself on load**
   (`componentes/TilemapComponent.js`). `desserializar` assigned
   `this.ativo = dados.ativo`, so any save lacking the field loaded with
   `ativo === undefined` (invisible + collision-skipped). Fix: default
   `true`, unwrap `config`. Also guards `camera.zoom` (undefined on the
   Renderizador's default camera object made culling math NaN).

10. **ParticleEmitter lost config on save/load**
    (`componentes/ParticleEmitterComponent.js`). `serializar` omitted
    `templateId`, `variacao`, texture fields, ground/object collision
    and splash settings; `desserializar` also did not unwrap
    `{config: …}` like its siblings. Fix: serialize the missing fields,
    unwrap config.

11. **ItemComponent lost fields + bypassed engine removal**
    (`componentes/ItemComponent.js`). `serializar` dropped
    `mensagemColeta` (exposed in the editor properties panel),
    `velocidadeFlutuar`, `amplitudeFlutuar`, `ativo` (and had a duplicate
    `autoPickup` key), so values reset on every save/load. Pickup also
    spliced `engine.entidades` directly, leaving `entidade.engine`
    pointing at the engine and skipping the re-sort flag. Fix:
    round-trip all fields (+ config unwrap); removal goes through
    `engine.removerEntidade` when available.

12. **Dialogue documented API produced garbage; listeners leaked**
    (`componentes/DialogueComponent.js`). Both READMEs document
    `adicionarDialogo({texto, nomePersonagem, avatar})`, but the method
    only accepted `(speaker, text)`, storing the object as speaker and
    `"..."` as text. Fix: accept the object form (maps
    `nomePersonagem/speaker/name`, `texto/text`, `avatar/portrait`),
    keeping the legacy form. Also adds `destruir()` (called by
    `Entidade.removerComponente`/`destruir`) removing the global
    keydown/mousedown listeners registered by `iniciar()`.

13. **Inventory accepted negative/NaN quantities**
    (`componentes/InventoryComponent.js`). `addItem(id, -5)` decreased a
    stack below zero; NaN permanently poisoned `qtd`. Fix: reject
    non-finite or `<= 0` quantities in `addItem`/`removeItem`.

14. **SoundComponent never stopped on removal**
    (`componentes/SoundComponent.js`). It defined `onDestroy()`, but the
    entity lifecycle calls `destruir()` (only one editor restore path
    calls `onDestroy`), so music/SFX kept playing after delete. Fix:
    add `destruir()` → `stop()`; `onDestroy()` kept for compatibility.

15. **SpriteComponent duplicated members** (`componentes/SpriteComponent.js`).
    Two identical `get/set assetId` pairs (second silently shadowed the
    first) and a duplicated `offsetY` assignment in `desserializar`.
    Fix: removed the duplicates; behavior unchanged (tested).

16. **Config-unwrap consistency** (UIComponent, InventoryComponent,
    ParallaxComponent, SoundComponent, LightComponent, DialogueComponent
    dialogos). These `desserializar` methods read flat fields directly,
    while siblings accept `{config: …}`-wrapped legacy data; wrapped
    saves loaded defaults instead of saved values. Fix: same
    `const cfg = dados.config || dados` unwrap everywhere (flat data
    unchanged).

### Editor / systems

17. **Undo-create / redo-delete left ghost entities in the engine**
    (`editor/HistoryManager.js`, `CmdCreateEntity.undo`,
    `CmdDeleteEntity.execute`). Both spliced `editor.entidades` and then
    called `engine.removerEntidade(this.entityId)` — passing the string
    id where `Engine.removerEntidade` expects the entity object
    (`indexOf` never matched, no-op). The entity kept updating/rendering
    in Play. Fix: pass `this.entity`.

18. **Asset ids collided within one millisecond; null-editor crash**
    (`editor/AssetManager.js`). Sprite/audio/folder ids were
    `prefix + Date.now()` only (the class already had an unused
    `nextId` counter), so same-ms creations duplicated ids and
    `obterAsset` returned the wrong asset. Fix: append `nextId++`.
    Additionally, the export player constructs `new AssetManager(null)`,
    but creation/removal called `this.editor.log` unguarded and threw.
    Fix: `this.editor?.log(...)` (6 sites).

19. **Player library crashed with any movement class**
    (`player/Player.js`, `atualizar`). It passed `this.engine.input`
    (plain `{teclas}` object) to `processarInput`, but every
    `Movimentacao*` subclass calls `input.teclaPressionada(...)` /
    `teclaPrecionadaAgora(...)`, which live on Engine (ScriptComponent
    already passes the whole engine for this reason). Fix: pass
    `this.engine`.

20. **Generated "Área de Mensagem" script was unparseable**
    (`movimentacao/GeradorScript.js`, `gerarScriptAreaMensagem`). The
    joined-string template over-escaped the color-tag regexes
    (`<\\\\/red>` in file → `<\\/red>` in output), turning `red` into
    regex flags: "Invalid regular expression flags" in
    `ScriptComponent.compilar`, instance null. Fix: halve the escaping
    on those 7 lines; generated `parseMensagem` verified functionally.

21. **Generated "Movimentação com Corrida" script was unparseable**
    (`movimentacao/GeradorScript.js`, `gerarMovimentacaoCorrida`). A
    premature `}` closed `atualizar()` right after the movement lines,
    leaving the animation block floating at class level plus a stray
    closing brace. Fix: removed the premature brace (animation logic
    now inside `atualizar`, as intended).

### i18n, HTML, build/check tooling, docs links

22. **i18n started in English despite declared pt-BR default**
    (`i18n/LanguageManager.js`). Constructor fell back to `'en'` while
    `defaultLanguage` is `'pt-BR'` (and `<html lang="pt-BR">`). Fix:
    fall back to `this.defaultLanguage`.

23. **Missing translation keys** (`i18n/translations.js`): `en` lacked
    `ui.typeInventory`; `pt-BR` lacked `component.sound` and
    `collision.solid`. Added all three. Key sets now identical:
    517 keys per language, 0 missing either way (verified by test).

24. **Stray text after `</html>`** (`index.html`): file ended with a
    literal `` ``` `` line (leftover markdown fence). Removed.

25. **README documentation links pointed at a nonexistent directory.**
    `README.md` and `README.pt-BR.md` linked
    `documentation/GAME_ENGINE_COMPLETA.md` (×4 each) and showed
    `documentation/` in the structure tree; the real folder is `docs/`
    and the file is `docs/GAME_ENGINE_COMPLETA.pt-BR.md`. Fix: repointed
    those 8 links and 2 tree labels. (Other dead links below in
    "Found, not fixed".)

26. **Committed `export/bin/` copies had drifted from source.**
    6 files differed initially (notably `engine/Renderizador.js`, whose
    stale copy still subtracted the camera in its draw helpers, and
    `engine/Engine.js` lacking the camera-dimension sync and culling
    exceptions). Re-synced all 39 `export/bin/*.js` files byte-for-byte
    from their source counterparts (19 files changed across the initial
    drift and this pass's source fixes). A test now pins byte-equality
    so future drift fails loudly. Note `js/Runtime.js`, `player/` and
    `i18n/` are not part of the bin set, unchanged.

27. **`check_build.js` reported false FAILs.** It matched the *first*
    `<script src>` / `<link href>` in `dist/index.html` — the JSZip CDN
    script and an absolute-CSS heuristic — so it printed
    "FAIL: Script path is NOT /lumina/" even when the Vite bundle was
    correctly under the configured base. Fix: select the `build-assets/`
    bundle entries and check them against the configured `/lumina/` base.
    After the fix it prints PASS/PASS against a real build (see Tests).

28. **Removals (disclosed).** Deleted 7 unreferenced one-off/backup
    files (verified: no imports, HTML, or docs reference them):
    - `append_hud.js`, `append_hud_fix.js`, `append_hud_docs.cjs` —
      one-off doc-append scripts; two hardcode a Windows path
      (`c:\Users\Uarek\…\documentation\manual_hud_editor.md`), and the
      `.js` ones cannot even run under the package's `"type": "module"`.
    - `movimentacao/fix.js` — dangerous stray: running it truncates
      `GeradorScript.js` to 4051 lines (the file is now ~4230 lines, so
      it would corrupt it). It also shipped in the `movimentacao/`
      folder that Vite copies verbatim to `dist/`.
    - `editor/EditorPrincipal.js.bak2`,
      `movimentacao/GeradorScript.js.bak2`, `i18n/translations.js.bak2`
      — stale backups (~493 KB total) that the Vite static copy also
      published into `dist/`.
    A test pins their absence. `check_build.js` was kept (read-only
    diagnostic, now truthful).

## Tests

No test harness existed (no test script, no test files). Added a
zero-dependency suite using Node's built-in runner — no packages to
install, works on the clean tree:

- `package.json`: `"test": "node --test"`.
- `tests/stubs.js` — minimal window/document/canvas/Image/localStorage
  stubs so engine modules load headlessly.
- `tests/core.test.js` (7 tests), `tests/components.test.js` (20 tests),
  `tests/systems.test.js` (18 tests). **45 tests total.**

Exact results on this machine (Node v24.21.0, clean tree, no
`node_modules` needed):

- `npm test` → **45 pass, 0 fail** (core 7/7, components 20/20,
  systems 18/18).
- `node --check` on all 102 `.js` files in the tree (source, tests,
  `export/bin`) → **0 failures**.
- Build (feasible here): `npm install` added 30 packages (the sandbox
  blocked esbuild's postinstall script with an allowScripts warning,
  yet Vite still ran), then `npm run build` → **success in ~0.9 s**,
  44 modules transformed, `dist/` produced (main bundle ~610 kB,
  chunk-size warning only), static copy of 15 items. Verified
  `dist/movimentacao/fix.js` and `*.bak2` are absent from `dist/`, and
  the fixed `node check_build.js` prints PASS for both bundle script
  and CSS against the configured `/lumina/` base.
  `dist/`, `node_modules/` and `package-lock.json` were removed again
  after verification (all gitignored regenerable output).
- Generated scripts: all 15 `GeradorScript` templates now produce
  parseable output, and each generated class instantiates against a
  fake entity (smoke probe; parseability is pinned by test).

Every fix above is pinned by at least one test named for its behavior,
except §24/§25 text-only items, which are pinned by content tests
(index.html tail; README path), and §27 (`check_build.js` needs a prior
build to mean anything; verified manually against the real `dist/`
output above, not pinned by unit test).

## Found, not fixed (with mechanism)

- **LightingSystem camera handling is inconsistent between call sites.**
  `LightingSystem.renderizarLuz` draws light positions at
  `world + offset` into the off-screen light canvas without applying
  the camera transform to `lightCtx`, and the final composite
  `drawImage` lands at `-offset`. `Engine.renderizar` calls it *after*
  `removerTransformacao` (`engine/Engine.js:249`) while
  `EditorPrincipal.renderizar` calls it *before* restoring
  (`editor/EditorPrincipal.js:2013`), so lights are misplaced by the
  camera offset/zoom differently in editor vs player. Fixing properly
  means making all three call sites (Engine, EditorPrincipal, Runtime)
  agree on one transform contract — beyond a smallest-change fix;
  left as-is and documented here.

- **Dead broken paste methods in the editor.**
  `editor/EditorPrincipal.js:1031` `colarEntidade_BROKEN()` and `:1132`
  `colarEntidade_OLD()` have no callers (the live `colarEntidade()` is
  at `:6984`). The BROKEN one is genuinely broken (`new Entidade(...)`
  with wrong argument order, instance call to the static
  `desserializar`), but unreachable. Left in place rather than deleting
  ~200 lines from the 7k-line editor in a perfecting pass; recommend
  the owner delete both in a cleanup commit.

- **README links to docs that do not exist in the tree.**
  `docs/MANUAL_DE_USO.md`, `docs/PARTICLE_SYSTEM.md`,
  `docs/tecnica/LIGHTING_SYSTEM.md`, `docs/03_animacoes.md`,
  `docs/04_scripting.md` (and `.pt-BR` variants, plus
  `documentation/MANUAL_DE_USO.md`) are referenced from both READMEs
  but no such files exist under `docs/`. There is no existing target to
  repoint to without inventing content, so these were left and listed
  here. (`.gitignore` also ignores a `documentation/` folder name that
  could explain the drift.)

- **Vite base is hardcoded to `/lumina/`.** `vite.config.js:5` sets
  `base: '/lumina/'`, so a production build references bundle assets by
  absolute `/lumina/build-assets/…` URLs. Serving `dist/` at a server
  root (or under any other subpath, e.g. the GitHub repo name) 404s
  those assets unless mounted at `/lumina/` (`vite preview` respects
  the base). The owner's deployment target is unknown from the tree, so
  the base was not changed; `check_build.js` now reports truthfully
  against whatever base is configured.

- **SpriteComponent early returns skip smoothing restore.**
  In `renderizar`, the placeholder-frame, `cols === 0`, and invalid-rect
  returns happen after `imageSmoothingEnabled` was changed and don't
  restore it. In the normal path this is masked because
  `Entidade.renderizar` wraps components in `ctx.save()/restore()`
  (canvas state includes smoothing). Direct calls to
  `SpriteComponent.renderizar` outside an Entidade could leak the
  smoothing flag. Not restructured in this pass.

- **ScriptComponent save drops non-primitive script state.**
  `serializar()` only persists primitive instance properties
  (`componentes/ScriptComponent.js:245`); array/object state (e.g.
  floating-text queues) is lost on save/load, and restore only copies
  onto existing instance keys. A deep-copy-with-guards change is
  possible but touches the hot-reload migration logic; documented, not
  changed.

- **Id generation elsewhere still uses `Date.now() + random`.**
  `EntidadeFactory`, ScriptComponent ids, and several EditorPrincipal
  paste/copy sites use `Date.now()` + `Math.random()*1000`, which can
  collide under fast successive creation. Only `AssetManager` was fixed
  (it had an unused deterministic counter and ids are lookup keys for
  assets). The systemic pattern is noted for a future pass.

- **`tVar` replacement-string edge.** `LanguageManager.tVar` passes the
  replacement value straight to `String.replace`, so a value containing
  `$&`/`$'` would be pattern-substituted. No translation in the tree
  uses `{{…}}` placeholders and there are no `tVar` callers, so this is
  unreachable today; left alone.

- **Browser-global assumptions.** Several modules reference `window`
  directly (e.g. `SoundComponent.play`, ParticleEmitter's
  `window.engine` lookup). They are browser-only by design (loaded via
  HTML script tags) and work there; headless Node use requires the
  stubs in `tests/stubs.js`. No behavior change made.

## Unverified (plainly)

- No browser run was performed (per brief: no emulator/browser
  verification was requested or attempted). All rendering fixes were
  verified headlessly through stub contexts recording draw calls and
  save/restore balance, not by looking at pixels.
- Editor UI flows in `EditorPrincipal.js` (7,164 lines) were audited by
  targeted tracing of the touched paths (render loop, entity removal,
  history commands, export template) and import/export checks, not
  line-by-line. The generated export template inside it was checked
  against the synced `export/bin/` set.
- `project.json` / `demo_game.json` (multi-MB sample projects) were not
  loaded into a running game; serialization changes were verified by
  round-trip unit tests on the components.
- `npm install` warned that esbuild's postinstall script was not run
  (sandbox allowScripts); `vite build` nonetheless succeeded and
  produced a complete `dist/`. A fresh-clone build in a normal
  environment should be re-run by the owner to confirm.

## Verification commands (exact)

```
npm test                  # 45 pass, 0 fail (Node v24.21.0)
node --check <each .js>   # 102 files, 0 failures
npm install && npm run build   # success, dist/ produced, then cleaned
node check_build.js       # PASS script / PASS css (after fix, §27)
```

---

# Second pass (fresh eyes, same day)

Scope and method: re-read the tree as if new, excluding everything
above (§1–28 and its found-not-fixed list were not redone). Five
scoped read-only audits (core, components, movement, editor, shell)
plus direct probes; every fix below was reproduced or traced before
editing, and pinned by a new test unless no headless harness exists
for the touched code (`EditorPrincipal.js` panels, browser DOM).
Numbering continues as S1… to avoid colliding with §1–28.

## Core engine / entities / lighting / audio

- **S1. `Engine.removerEntidade` never destroyed components.** It only
  spliced and nulled `engine`, so deleted entities kept music playing
  and Dialogue global listeners leaked forever (no caller anywhere
  called `entidade.destruir()` on delete/death/pickup). It now runs
  `destruir()`/`onDestroy()` per component but deliberately does NOT
  clear the component Map (editor undo re-adds the same object).
  `iniciarPlayMode` got the same loop instead of dropping the array.
- **S2. Self-removal during update skipped the next entity.**
  `Engine.atualizar` iterated the live array; A removing itself made
  the iterator skip B for that frame (mass removals skipped many).
  Both branches now iterate a snapshot copy.
- **S3. A throwing draw leaked the canvas save stack and killed the
  loop.** `Entidade.renderizar` had no per-component catch (unlike
  `atualizar`), and `Engine.renderizar` had no `finally` around the
  camera restore, so one bad component left `saves=2 restores=0` and
  the loop's catch stopped the game. Per-component catch added; the
  entity loop is wrapped in try/finally.
- **S4. NaN recovery guarded only `y`.** `velocidadeX = NaN` poisoned
  `x` forever (invisible entity, culling comparisons false) while the
  `y` control recovered. Both guards now test `x || y`. The
  constructor also assigned raw `startX = x` (unsanitized), so a NaN
  spawn point survived even after `x` was reset — now `startX = this.x`.
- **S5. `Entidade.serializar` returned the live `tags` array.**
  Mutating a saved snapshot mutated the entity (§2 fixed only the
  load side). Now emits a copy.
- **S6. Lifecycle never fell back to `onDestroy`.** `Entidade`
  `removerComponente`/`destruir` called only `destruir()`;
  `onDestroy`-only legacy components were skipped. Both sites (and S1)
  now fall back.
- **S7. `Camera.definirZoom(NaN)` poisoned zoom permanently** (clamps
  propagate NaN; `aplicarTransformacao` guarded x/y but not zoom), and
  `mover(NaN, …)` was unguarded. Both now ignore non-finite input.
- **S8. NaN loop timestamp poisoned every later frame.** The dt clamps
  (`> 0.1`, `< 0`) are both false for NaN and NaN landed in
  `tempoAnterior`. Non-finite dt is now treated as 0.
- **S9. `EntidadeFactory` re-assigned raw `x/y/startX/startY` after
  the constructor sanitized them**, resurrecting NaN. Redundant block
  removed (see also S4 for the constructor half).
- **S10. `MaquinaEstado.definirEstadoInicial` skipped `entrar`** when
  the entity was already bound (order entity→initial-state left the
  initial state never entered; `mudarEstado` did it correctly). Now
  exits the old state and enters the new one when bound.
- **S11. Edge-triggered keys survived while `simulado=false`** and
  fired on the first Play frame (e.g. a jump pressed in edit mode).
  `Engine.atualizar` now clears `teclasPrecionadas/Liberadas` before
  the early return.
- **S12. Lighting canvas reallocated every frame.** The size check
  compared the 2× light canvas against the unscaled screen size
  (`2W !== W` always), so `atualizarTamanho()` ran per render.
  Compares against the scaled size now. Distinct from the pass-1
  camera-transform item for this file.
- **S13. Flicker trough intensity 0 popped to full.** Three sites used
  `_currentIntensity || intensidade`; at the clamp trough 0 is valid
  and became the configured intensity. Now `!== undefined` checks.
- **S14. Audio asset volume 0 played at full volume** (`metaVol || 1.0`
  in `AudioManager.play`; the sync side preserves a real 0), and
  `playMusic` while muted returned before `stopMusic()`, keeping the
  old track silently playing (unmute resumed it instead of the
  requested track). Both fixed.

## Components

- **S15. Collision trigger classification was wrong.** It tested
  `entidade.isTrigger` (a property `Entidade` does not have) instead
  of the other entity's `CollisionComponent.isTrigger`: a solid
  trigger zone produced a spurious `onCollisionEnter` every frame
  (plus the correct trigger enter) and physically blocked the mover.
  It also `return`ed from the whole scan after the first trigger
  contact, never visiting later entities. Classification now uses the
  other component; trigger contact skips resolution per-entity
  (`continue`), not per-scan.
- **S16. `onTriggerStay` was gated by the wrong lookup.** The gate was
  `entidade.obterComponente('ScriptComponent')` on the *mover* — both
  loaders register scripts under unique keys (`Script_X`, `script_…`),
  so the gate was never true in loaded games, and the trigger-side
  script's stay depended on the mover having a script. Stay now fires
  per-target unconditionally (the dispatcher no-ops without a handler).
- **S17. Inactive triggers still fired.** `verificarTriggers` filtered
  only on `isTrigger`, not `ativo`. Added.
- **S18. `MapCollision` tile argument was dropped.** The call passed
  `{x, y}` as a 4th argument to a 3-parameter dispatcher. The
  dispatcher now forwards an optional extra argument.
- **S19. Saved collision size was overwritten on editor load.** Editor
  reconstruction desserializes *before* `adicionarComponente`, whose
  `inicializar` auto-fit `32 → entity size` then corrupted an explicit
  saved 32 on a 64 entity every load (the export template's opposite
  order kept it — editor≠player divergence). `desserializar` now flags
  `_veioDeSave`; auto-fit only applies to freshly created components.
- **S20. KillZone: `resetPosition` was dead configuration.** Priority 2
  delegated to `player.morrer()` whenever it was a function — but base
  `Entidade.morrer()` exists on every player, so it always won,
  ignoring the zone's reset point and any `onDeath` script. Delegation
  now requires an *instance-assigned* `morrer` (the RespawnScript
  pattern `this.entidade.morrer = …`), falling through to the
  checkpoint/`resetPosition` respawn (probe: respawn at 10,20 instead
  of configured 777,888). Also: new `ativo` field (serialized,
  checked in `atualizar`/`onTriggerEnter` — the component had no way
  to be disabled), player recognition now accepts `nome 'player'` and
  the `player` tag (was exact `tipo`/`'Player'` only), the global
  kill line width divides by camera zoom (was hardcoded zoom 1), and
  the debug-div creation is guarded (no DOM → death still works).
- **S21. Checkpoint player recognition** aligned with S20 (tag or
  `nome 'player'` now save; was exact-match only).
- **S22. Item pickup farmed every frame** when `destroyOnPickup=false`:
  no collected flag existed, so standing on the item granted it each
  frame (probe: quantity 3 after 3 frames). One-shot `coletado` flag
  added. The 0-size "failsafe" that forced entity `largura/altura` to
  32 on first update was removed (mutated persisted size every frame,
  undoing §2's zero-size preservation), and loaded `quantidade` is
  clamped to an integer ≥ 1 (negative values made the item
  uncollectable because Inventory rejects them).
- **S23. ParticleEmitter: emission backlog burst.** At the particle
  cap the accumulator grew without bound (10s at cap = instant full
  burst on release, probe: accumulator 9.9s, 5 particles in 1ms), and
  `taxaEmissao <= 0` computed a non-positive interval that filled the
  emitter instantly. The loop now drains the accumulator even at the
  cap (discarding excess spawns) and only emits for finite positive
  rates. `colidirComObjetos` now reads `this.entidade.engine` first
  (was `window.engine/editor` globals, wrong scene or ReferenceError
  headless). The textured-particle tint block (`multiply` +
  `destination-in`) was removed: `destination-in` erases everything
  already drawn outside the particle's rect and `save/restore` does
  not restore the composite op — one textured particle wiped the
  screen behind it. `reiniciar()` now clears `respingos` too, and
  `desserializar` reloads the texture image when `texturaUrl` is
  present (it was never recreated on load; textured emitters drew
  circles forever).
- **S24. ScriptComponent lifecycle holes.** (a) If `processarInput`
  threw, the catch nulled `instance` and the next line dereferenced
  `this.instance.atualizar` — now re-guarded. (b) No `onTriggerStay`
  proxy existed, so user `onTriggerStay` hooks were unreachable —
  added. (c) No `iniciar()` proxy: `Entidade.iniciar()` calls
  `comp.iniciar()`, which ScriptComponent lacked, so script
  `iniciar()` (StatsRPG/MorteAnimacao templates depend on it) never
  ran in editor Play or export — added. (d) `destruir()` only nulled
  the instance, never calling the script's `onDestroy`/`destruir`
  cleanup (audio loops leaked) — now calls it; the instance is kept
  (not nulled) because engine removal also fires on the editor's
  delete-with-undo path and the same object is re-added. (e)
  `desserializar` was the only component not unwrapping `{config}` —
  aligned.
- **S25. SoundComponent `stop()` killed global music unconditionally**,
  including on `destruir()` of a music component that never played
  (one stopped component silenced another's track). Music stop now
  requires `this.playing`. `window` references guarded; loaded volume
  rejects NaN.
- **S26. Load-boundary NaN/zero losses (remaining).**
  `CameraFollowComponent.smoothSpeed: NaN` propagated through its
  clamp into a permanently frozen camera — finite-guarded.
  `LightComponent` lost valid zeros on every load via `||`
  (`raio 0 → 200`, `coneAngulo 0 → 45`, `flickerAmount 0 → 0.2`,
  `flickerSpeed 0 → 5`) — now `!== undefined`, with a finite guard on
  `intensidade`.
- **S27. Serialization field loss.**
  `UIComponent.ativo` and `InventoryComponent.ativo` were not
  serialized (a disabled HUD/inventory resurrected on load) — now
  persisted. `SpriteComponent` lost `framePadrao` and direct `source`
  (source-only sprites reloaded with no image) — both persisted and
  restored (`setSource` on load); a conditional `assetId` assignment
  left stale ids on instance reuse — now unconditional. `Tilemap`'s
  `bloqueado` flag persisted.
- **S28. Reference aliasing on save/load (both directions).**
  `dialogos`, `animacoes`, `tiles`, `elementos`, `items` (load),
  parallax `layers` (load also mutated the caller's layer objects by
  filling defaults) were shared by reference, so post-save edits
  corrupted snapshots and post-load edits mutated the caller's save
  object (probe: `saved.items[0].qtd` 1→3). Inventory's serializar
  already deep-copied; the rest now copy in both directions.
  `DialogueComponent.clonar()` also dropped `opacidadeFundo` (clone
  reverted 0.33→0.8) — copied now.
- **S29. `DialogueComponent` crashed on a dialogue without `text`**
  (`text.split` on undefined) and skipped its `restore()`. `wrapText`
  coerces missing text to `''`.
- **S30. Inventory fractional quantities** (1.5 gems) were accepted;
  `addItem`/`removeItem` now require integers.
- **S31. Tilemap crashed per-tile without an AssetManager**
  (`assetManager.obterAsset` on undefined). Optional chaining falls
  into the existing placeholder branch (standalone-Engine path;
  both in-tree hosts wire a manager).
- **S32. Parallax clone/load image corruption.** `clonar()` JSON-copied
  a live `Image` into `{}`; rendering then treated `{}` as an image
  (NaN sizes, throwing `drawImage`). Clone/load now strip `image`
  (reload via asset), load fills full layer defaults (a minimal
  legacy layer without `speedY` produced NaN scroll and vanished),
  rendering prefers the resolved asset over a stale cached image
  (changing `assetId` kept drawing the old image), and a layer whose
  asset is still loading counts as drawn (no magenta fallback box
  behind the parallax during load, mirroring SpriteComponent).
- **S33. UIComponent:** `entidade.selecionada` (never exists; the flag
  is `selecionado`) made the editor selection border/mock dead at two
  sites — fixed. `{val}`/`{max}`/`{pct}` used single `replace` (only
  first occurrence substituted) — now `replaceAll`.
- **S34. SpriteComponent animation advance was single-step** (max one
  frame per update regardless of elapsed time; speed-60 at dt 0.05
  advanced 1 frame with eternal backlog) — now advances all due
  frames (loop wraps, non-loop clamps), with an empty-frames guard.
  Asset swap merged animations (`{...old, ...new}`) so a previous
  asset's animations persisted forever — a changed asset now
  replaces. `setSource(asset.source)` no longer fires for empty
  sources, the headless `window.editor` reference in `atualizar` is
  guarded, and `_piscando`/`_tint` reads tolerate a detached
  component. Serialized `animacoes` strip `_runtimeImage` (see S52).

## Movement / player / generated code

- **S35. Generated movement templates double-integrated position
  (HIGH, user-visible).** Basica/Corrida/Dash/Plataforma templates did
  `entidade.x += velocidade*dt` in `atualizar` AND `Entidade` integrates
  velocity after components: 2× run speed, ~2× jump (probe: 40px
  instead of 20px per 0.1s at speed 200). Direct integration removed;
  Dash now drives via `velocidadeX/Y = direcao * velocidadeDash`
  (checked before overwriting so the dash-end state still sees WASD
  velocity) instead of adding position + WASD drift on top.
- **S36. Generated Plataforma ignored its `gravidade` parameter**
  (hardcoded 1200; the editor passes the value). The parameter is now
  emitted into the generated constructor when finite.
  (`alturaChao` remains unused in the generated template — see
  found-not-fixed.)
- **S37. Generated patrol enemy: knockback velocity never cleared**
  (`receberDano` set `velocidadeX`; patrol moves `x` directly and never
  cleared it, so the engine integrated the push forever) — zeroed when
  hitstun ends. Its audio called `engine.audioManager.tocar/parar`,
  an API that does not exist on `Engine` (all patrol sounds dead) —
  routed through `window.AudioManager.play` with a proper loop handle;
  walk-sound selection no longer reads `velocidadeX`, which patrol
  never sets.
- **S38. Generated SimuladorMorte had no input handler** (only
  `simularMorte()`), so the debug key did nothing. Added the same
  `processarInput` the library version has.
- **S39. Generated melee combo-text fallback read `comp.instancia`**
  (typo; the property is `instance`) — fallback never fired. Fixed.
- **S40. REMOVAL: dead duplicate `gerarGenerico` in GeradorScript.**
  Two definitions existed (~900-line platform/wall-jump template at
  old line 1453 and a comment-only stub at old line 2366); in JS the
  later definition wins, so the big one was unreachable dead code
  (and contained latent undefined-variable defects if revived).
  Deleted the dead first definition (913 lines); live behavior
  (stub fallback for unknown movement names, shadowed templates)
  unchanged. Verified by syntax check and the template tests.
- **S41. Library `MovimentacaoPlataforma` was inert through `Player`.**
  All states had empty `aoAtualizar` ("Engine cuida") but `Player`
  never integrates velocity or gravity, and `noChao` is only set by
  `CollisionComponent` on `Entidade` (`estavaNoChao` is assigned
  nowhere) — probe: 10 frames of input left the player at rest with
  `vy=-500` set but never applied, stuck outside `chao`. States now
  integrate (`x += vx*dt`, gravity, `y += vy*dt`) with a floor at
  `alturaChao` (base = y + altura) that sets `noChao`. Also fixed the
  `gravidadeParam || 1000` trap converting an explicit 0 to 1000.
- **S42. Library Dash press eaten from standstill.**
  `parado→andando` was registered before `parado→dash`; transitions
  take the first match, so direction+dash from idle only walked and
  the edge-triggered dash was lost. Dash transitions now register
  first for `parado`. Facing is also now tracked: `processarInput`
  records the last non-zero direction, and a dash with no current
  input uses it instead of always going down. Cooldown now ticks
  during the dash (matching the generated version: ready
  `cooldownDash` after dash *start*, not after its end).
- **S43. ConfiguradorPlayer turned key parameters into NaN.** String
  params (`teclaPulo ' '`, `teclaDash`, `teclaCorrida`) were rendered
  as `<input type=number>` and `parseFloat`'d on apply (`' '` → NaN),
  so jump/dash/sprint keys could never match. String params now use
  text inputs and are applied verbatim; numbers still parse.
- **S44. StatsRPG (library script file) accepted destructive amounts:**
  `receberDano(NaN)` poisoned hp to NaN forever, negative damage
  healed above max (90→138), `curar(-200)` drove hp negative without
  the death path, `gastarMana(-10)` added mana above max,
  `ganharXP(-50)` went negative — and `xpProximo = 0` made
  `ganharXP` loop forever (`xp >= 0` always, threshold stays 0). All
  five methods now require finite positive amounts (XP loop also
  requires `xpProximo > 0`).
- **S45. InfiniteRunnerController:** the default jump key `'Space'`
  never matched because `Engine` stores `e.key` (`' '`); the token is
  now mapped to `' '`. `atualizar` dereferenced `entidade.engine`
  unguarded (headless/preview crashed the script instance) — guarded.
  `entidade.selecionada` typo → `selecionado` (also in
  ProceduralTerrainGenerator).
- **S46. ProceduralTerrainGenerator:** `new Entidade('Chao')` gave
  every chunk the same id `'Chao'` and default name (first arg is id)
  — now unique id + real name via a per-instance counter. Pooled
  chunks were never removed from `engine.entidades` (invisible but
  still updated/collidable, list growing unbounded) — pooling now
  removes via `removerEntidade` and reuse re-adds via
  `adicionarEntidade` (pushing directly had also left
  `chunk.engine` unset and sorting unmarked). `chunkSize <= 0` and
  non-positive obstacle distances looped forever generating — guarded
  breaks.
- **S47. `Player.definirMovimentacao(null)` threw.** Now stores null
  and skips initialization (`atualizar` already null-checks).

## Runtime / player.html / shell

- **S48. `js/Runtime.js` dropped SoundComponents** (registry omitted
  `SoundComponent`; export template has it) — imported and registered.
- **S49. Runtime scene background never applied.** It read
  `projeto.cena.corFundo` (never written by the editor, which saves
  `sceneConfig.backgroundColor`) and wrote it to `engine.corFundo`
  (a property nothing reads). It now applies
  `sceneConfig.backgroundColor` (legacy `cena.corFundo` fallback) via
  `renderizador.definirCorFundo`, mirroring the export template.
- **S50. Runtime `ent.iniciar()` ran before components existed.**
  `adicionarEntidade` calls `iniciar()` first (empty component map),
  so Sound autoplay, Dialogue auto-open, and script `iniciar()` never
  fired in Runtime-loaded games (editor load orders these correctly).
  `iniciar()` is now called again after components are attached
  (first call is a no-op on the empty map). Also: `ent.id.replace`
  crashed on id-less legacy saves (now `String(ent.id || '')`),
  `imageSmoothing` was forced OFF whenever `config` existed
  (`!!undefined`) — now applied only when boolean — and two scripts
  of the same class collided on the `Script_<nome>` key and the
  second overwrote the first in the Map (keys are now uniquified per
  entity; test pins both instances + both `iniciar()` calls).
- **S51. Root `player.html` factory dropped four component types**
  silently (`Dialogue`, `KillZone`, `Checkpoint`, `Light` — no
  default warning either). Cases added mirroring `export/index.html`,
  unknown types warn, components are registered under their saved id
  (a second same-class script overwrote the first, same bug as S50),
  the classic `engine/AudioManager.js` script is loaded (Sound plays
  were silent no-ops), asset `sons` are published to
  `window.GameAssets` (was a TODO), `LightingSystem` is created and
  fed `projectData.lighting` (was absent), and the empty
  `sceneConfig.backgroundColor` block now actually applies the color.
- **S52. REMOVAL: `js/export_template/` deleted.** Nothing referenced
  it (the live export generates its player HTML inline in
  `EditorPrincipal`), and it could not load a game (no data file;
  Runtime default fetch 404s). `js/Runtime.js` itself is kept (S48–S50
  fix it for embedding use).
- **S53. Committed `export/index.html` resynced** with the generated
  template: loading text and fatal-error text were English in the
  committed copy, pt-BR in the generator. (A pinning test now guards
  both strings; `export/bin` already matched source, re-verified.)
- **S54. `package.json` `files` omitted `i18n/`** (and `js/`), which
  the shipped editor requires (`index.html` links
  `i18n/language-selector.css`, `EditorPrincipal` imports
  `../i18n/LanguageManager.js`) — an npm tarball editor would have
  been broken. Both added. `engines.node` raised `>=14` → `>=20.19.0`
  (the floor Vite 7 actually requires; 14 could never install).
- **S55. `check_build.js` could not fail.** No `process.exitCode`
  anywhere: FAIL branches and the missing-dist catch printed but
  exited 0 (reproduced: ENOENT with exit 0). Failures now set
  `process.exitCode = 1` (including no-script/no-css cases), and the
  expected base is derived from `vite.config.js` instead of a second
  hardcoded `/lumina/` that had already drifted once (§27).
- **S56. i18n duplicate keys.** Each language object defined some keys
  2–3 times; JS keeps the last, hiding the rest. Worst case
  `comp.movimentacaoPlataformaScript.ParedeEsq` rendered as
  "Velocidade"/"Wall Left (Debug)" instead of "Parede Esquerda"/
  "Left Wall" (a stray later copy). Duplicates removed per language
  (pt 21 occurrences, en 44), keeping the first for `ParedeEsq`
  (correcting the label) and the last elsewhere (preserving every
  currently displayed string, e.g. pt `settings.title`). Key counts
  unchanged at dedup time; two pt-BR values that were byte-identical
  English (`sprite.available`, `tilemap.hintSource`) are translated;
  `toolbar.play` added to both languages (518 keys) because
  `i18n/INTEGRATION_EXAMPLE.html` referenced it and it never existed
  (its root-relative paths are intentional — the snippet is meant to
  be pasted into the root `index.html`). `LanguageManager.t()` used
  truthiness, so an empty-string translation would fall through to
  fallbacks — now `!== undefined` (latent: no empty values exist).
- **S57. `.npmignore` `*.bak` → `*.bak*`** (aligned with `.gitignore`;
  a `*.bak2` under a whitelisted dir would have shipped to npm).
- **S58. Dead doc links (new ones beyond pass 1).**
  `docs/GAME_ENGINE_COMPLETE.md` TOC items 10–16 pointed at anchors
  the truncated English file (ends at §9) does not contain — removed
  with an explanatory comment. `docs/PLAYER_MOVEMENT_GUIDE.md` and
  its pt-BR twin linked `COMBAT_SYSTEM.md`/`ENEMY_AI.md`, which do
  not exist — bullets removed with a comment (the 03/PARTICLE links
  above them remain as documented in pass 1).

## Editor

- **S59. Property undo/redo was entirely dead.** `CmdChangeProperty`
  looked entities up by string id, but all four call sites pass a
  target *object* (`ent`, a component, the sprite, `comp.instance`),
  so `find(e.id === objeto)` never matched: undo consumed a stack
  step and did nothing. The command now accepts id-string (legacy) or
  a direct target (entity/component/script instance) and resolves
  refresh against the selection. The script-prop site also coerced
  `dataset` old values by type (string `"5" !== 5` generated undo
  steps for no-change edits).
- **S60. History survived project switches.** Stacks were never
  cleared on load/new/restore: Ctrl+Z after loading another project
  pushed the previous project's entity into the new scene (probe
  confirmed). `HistoryManager.clear()` added and called from
  `aplicarProjeto` and `novoProjeto` (restore goes through
  `aplicarProjeto`). `CmdDeleteEntity.undo` also appended at the end
  losing hierarchy/z-order position — it now restores the recorded
  index.
- **S61. Component factory drift in `aplicarProjeto`.** The load
  factory lacked `SoundComponent` and `LightComponent` (both silently
  dropped on every project load and every Play→Stop cycle; the other
  three reconstruction sites had them) and contained a bogus
  `PhysicsComponent` branch (`new PhysicsComponent()` — no such class
  exists anywhere; ReferenceError swallowed per component). Sound and
  Light added; the dead branch removed. `aplicarProjeto` also cleared
  both entity lists before validating (one malformed entry wiped the
  scene and aborted the load) — per-entity try/catch now skips bad
  entries, and an empty load deselects instead of leaving the
  previous project's entity selected.
- **S62. Scene replacement bypassed component cleanup.**
  `removerEntidadeSelecionada` spliced/filtered arrays directly
  (music kept playing, Dialogue listeners leaked, `entidade.engine`
  not nulled — redo via history *did* clean up, inconsistent), and
  `aplicarProjeto`/`novoProjeto`/live restore assigned empty arrays
  the same way. All now go through `engine.removerEntidade` (S1 makes
  this safe for undo). The HUD entity's `bloqueado = true` flag was
  never checked by any delete path — delete now refuses blocked
  entities.
- **S63. `selecionarEntidade(null)` left the properties panel showing
  the deleted entity** (panel refresh ran only for non-null; undo/
  redo paths rely on the null call). Refresh is now unconditional
  (`atualizarPainelPropriedades` already handled null).
- **S64. REMOVALS: dead shadowed methods in `EditorPrincipal`.**
  Duplicate definitions silently shadowed earlier copies: `parar`
  (×2), `alternarModo` (×2), `salvarEstadoInicial` (JSON-string
  snapshot vs live object form), `restaurarEstadoInicial` (a ~320-line
  manual restore vs the live short `aplicarProjeto` delegate), and
  `ativarFerramentaBrush` (×4 total, live one handles solidifier).
  Deleted the earlier dead copies only (behavior identical — later
  definitions were already the live ones); exactly one definition of
  each remains. Edits to the dead copies previously did nothing.
- **S65. Asset drag-drop misused the `Entidade` constructor:**
  `new Entidade(worldPos.x, worldPos.y, asset.width, asset.height)`
  against `constructor(id, nome, x, y)` spawned every dropped sprite
  at (64, 64) with a float coordinate as its id (name overwritten
  next line masked it). Now `Entidade(uniqueId, asset.nome,
  worldPos.x, worldPos.y)` with size set after.
- **S66. Animation format split-brain.** `criarEntidade` seeded
  `animacoes.idle = []` (array) while the canonical shape is
  `{frames, speed, loop}` — `animacaoCompleta()` throws on arrays and
  advance goes NaN. Seeds are objects now. The palette→animation drop
  handler called `.push()` on the canonical object (threw, swallowed
  by its empty catch — drop silently no-opped): it now pushes into
  `.frames` (array entries tolerated for legacy data).
- **S67. Misplaced KillZone block in the script anim-drop handler**
  referenced undeclared `tipo`/`novaEntidade`, throwing on every
  drop (swallowed; panel never refreshed). Block deleted.
- **S68. `_runtimeImage: {}` persisted into project files (39× in
  each sample project).** The editor animation editor stores a live
  `Image` on the animation object; JSON turned it into `{}` on save,
  and reopening treated `{}` as a loaded image. Stripped in
  `EditorAnimation.salvar()` and in `SpriteComponent.serializar()`
  (S28 site).
- **S69. HTML injection via names.** Asset/entity/folder names flowed
  into `innerHTML` at several panel sites and through `EditorPrincipal.log()`
  (e.g. delete logs print entity names) — a crafted project file with
  HTML in a name executed script in the editor origin. `log()` now
  escapes its message centrally; name interpolations in PainelAssets
  (folder title, asset label), EditorAudio list, EditorParticle list,
  and EditorAnimation's animation list are escaped.
- **S70. Save/load robustness:** `salvarProjeto` hard-required
  `CompressionStream` (whole save failed where unavailable) — falls
  back to plain JSON (the loader's gzip fallback already reads it).
  `carregarProjeto` cleared the file input only on success (a failed
  load could not re-select the same file) — now in `finally`.
  Live `colarEntidade` never refreshed the entity counter (added) and
  generated script ids with a trailing space (trimmed). The hierarchy
  drop handler parsed `JSON.parse` unguarded (dropping external text
  threw inside the listener) — now try/caught, matching the other
  drop handlers.
- **S71. AssetManager global sync never deleted.** `syncGlobalAssets`
  only added to `window.GameAssets/GameAssetsMeta`, so removed or
  replaced audio kept playing (AudioManager reads GameAssets) and
  `limpar()` (New Project) leaked the previous project's folders. Sync
  now rebuilds both maps from current assets (purging stale ids) with
  a `window` guard; `limpar()` clears folders and re-syncs.
  `serializar()` returned live arrays including `imagem` elements
  (saved as `"imagem": {}`) — now deep copies without the live Image;
  `desserializar` deep-copies its input arrays.
- **S72. Animation editor source dropdown never listed any asset.**
  It iterated `Object.values(assetManager.assets)` (the two arrays
  `{sprites, sons}`) and filtered `tipo 'imagem'/'spritesheet'`
  (real type is `'sprite'`) — always empty; the matching-asset lookup
  had the same shape bug. Both now iterate `assets.sprites`.
  Hitbox numeric inputs wrote `NaN` for cleared fields (saved as
  `null`) — non-finite input is now ignored (2 sites).
- **S73. PainelAssets:** deleting a folder re-parented only sprites;
  its audio assets kept the dead `folderId` and became permanently
  invisible in the tree (recursive render from root). Sons are
  re-parented now. The folder drop zone accepted only
  `asset_sprite` while dragstart emits `asset_audio` for sounds
  (dragging audio onto a folder silently did nothing) — both accepted.
  Audio preview was never stopped on re-render or asset delete
  (orphaned playback; also the upload handler fired
  `AudioManager.play(id, 0)` and discarded the controller, leaking
  one silent playback per upload) — preview now stops on re-render/
  delete and the upload controller is stopped immediately.
- **S74. TilePalette:** clicking an asset with no image crashed
  (`currentAsset.elemento.width` on null; draw handled it, click did
  not) — guarded. Switching assets kept the old `selectedTile`/
  `lastClick`, drawing the previous asset's selection rect on the new
  image and measuring Shift-clicks from stale coordinates — reset on
  load. The grid loop bounded by the *zoomed* canvas size while
  drawing in unscaled coordinates (truncated at zoom < 1) — now
  bounded by image size. Big-brush (Shift) selection dropped the
  `ceiling` flag the single-click branch sets (and had duplicated
  `sheetWidth`/`solid` keys) — aligned.
- **S75. EditorSpriteSheet:** frame-size inputs accepted negatives
  (`parseInt || 32` keeps truthy negatives), making the grid loop
  `x += w` never terminate (tab freeze) — clamped ≥ 1 like
  EditorAnimation's slicing. `carregarImagem` polled
  `requestAnimationFrame` until `naturalWidth > 0` with no error/timeout
  exit (undecodable file spun forever, even after close) — bounded
  wait with an error exit.
- **S76. FileReader completion races (3 sites).** EditorAudio,
  EditorAnimation, and EditorParticle read `this.selectedAsset` /
  `animacaoSelecionada` / `templateSelecionado` *inside* `onload`;
  switching selection or deleting during a slow read overwrote the
  wrong asset or threw on null. Each now captures its target at
  `change` time (PainelAssets already did this correctly).

## Found, not fixed (second pass)

- **`Engine` input listeners can never be removed.** Three anonymous
  `window` listeners are registered per `Engine` with no teardown
  method, so repeated Engine creation accumulates dead handlers.
  Production hosts create one engine per page, which bounds the
  growth. Fix (store bound refs + a removal method) touches the
  constructor used by every host; left documented.
- **`LoopJogo.definirFPS` does nothing.** It sets `intervaloFrame`,
  which `loop` never reads; target FPS is silently ignored and no
  in-repo caller exists. Implementing a throttle (skip frames vs
  accumulate dt) changes physics cadence semantics — owner's call.
- **`CameraFollowRunner` vertical/zoom semantics are ambiguous.**
  It sets `camera.y = targetCenterY + offsetY` (player center at the
  screen top at the default `offsetY=0`, ignoring zoom), while its
  comments claim both "centralized" and "300px from the left edge"
  for X. The two readings conflict; picking one changes camera
  behavior for existing users. Left for the owner.
- **Death-freeze contract (`ativo` on script instances).**
  `MorteAnimacao.desabilitarMovimento` sets `instance.ativo = false`
  expecting movement scripts to stop, but `ScriptComponent.atualizar`
  never checks `ativo`, so the freeze depends on component order.
  Related: the generated fade lookup searches for a `fade`-named
  script with `ativar()`, but `DeathScreenScript` exposes
  `onDeath`/`aoMorrer` instead, so the generated pair never finds
  each other (the generated fallback dialog works standalone).
  Fixing needs a resume-side contract (who re-enables on respawn) —
  not changed.
- **Generated Plataforma `alturaChao` parameter still unused.**
  The template receives it from the editor but has no floor at that
  height; ground truth is tilemap/entity collision in that context.
  Emitting a floor clamp would fight tilemap levels. `gravidade`
  (S36) was safe to wire; `alturaChao` is documented here instead.
- **Speculative items from the core audit, noted not fixed:**
  `ImageCache` can resurrect a cleared entry when a load finishes
  after `limpar()`/`remover()` (module has no callers today);
  `Entidade.morrer` respawn-by-name ignores the `player` tag (only
  matters for hand-built entities with a custom name and no type);
  the hardcoded 2000px gravity floor in `Entidade.atualizar` would
  break levels taller than 2000px (commented as an intentional
  fallback); a negative/NaN light radius would throw inside
  `createRadialGradient` (now caught per-component by S3, but still
  needs corrupt light state).
- **Collision bounds snapshot is stale within a pass** (speculative,
  unprobed): `verificarColisaoEntidades` captures bounds once, then
  mutates `entidade.x/y` during resolution and reuses the snapshot
  for later entities. Same-axis repro was masked by velocity
  zeroing; left alone.
- **Checkpoint/KillZone `inicializar` mutations are irreversible**
  (Checkpoint forces `isTrigger`, KillZone rewrites entity gravity/
  velocity and its collision's `ativo`): removing the component does
  not restore prior entity state. May be intended permanence;
  flagged as lifecycle asymmetry only.
- **Melee template instant-kill fallback:** enemies without
  `receberDano` fall through to immediate `morrer()`/`destruir()` in
  `aplicarDano` (primary paths work). Left as designed escalation.
- **EditorParticle preview emitter is recreated on every slider
  `input`** (particles reset per tick — preview jitter, not
  correctness). Left.
- **Export fetch failures are warn-only** while success is still
  logged (a zip with missing `bin/` files reports completion).
  Verified mitigations today: every listed file exists on disk and
  Vite static-copies the folders to `dist/`, so served paths resolve
  in a normal build.
- **Vite build still excludes `player.html` and the sample data
  files** (`rollupOptions.input` is only `index.html`; static-copy
  omits them), so a `dist/` deploy cannot serve the root player
  (its `fetch('project.json')` works from the repo root, where the
  file exists). The editor ZIP export is unaffected. Whether
  `dist/` should host the player is a deployment decision.
- **`.gitignore` still ignores `package-lock.json`** (Vite
  resolution not reproducible from a fresh clone). Left as found.
- **Pass-1 found-not-fixed items all remain** (dead `*_BROKEN/_OLD`
  paste methods, LightingSystem camera-transform inconsistency
  across the three call sites, SpriteComponent smoothing early
  returns, ScriptComponent non-primitive save drop, browser-global
  assumptions in the remaining sites, `Date.now()` id pattern
  elsewhere, `tVar` `$&` edge, Vite `/lumina/` base, documented dead
  README links). S12/S13 touch `LightingSystem.js` by different
  mechanisms than the pass-1 camera item, which is unchanged.

## Checked and clean (second pass)

- i18n placeholder parity and key sets (518/518 after S56), all
  live `t()`/`data-i18n` keys resolve, no `data-i18n` on
  input/select elements (the `updateDOM` value-overwrite path has no
  live trigger).
- Camera conversions/transform order, LoopJogo start/stop/clamps,
  Renderizador smoothing-after-resize, Engine lazy sort/dirty flags
  and resource dedup, Entidade wall-blocking signs and bounds math.
- Component camera double-subtraction: none remaining; save/restore
  balance on normal paths everywhere except the previously
  documented Sprite smoothing returns; Dialogue is the only
  component registering global listeners and both exit paths remove
  them.
- Generated templates after S35: all 15 survive active-input +
  death-path smoke runs headlessly (probes plus the new tests).
- Library Basica/Corrida through `Player` (diagonal normalization,
  sprint, transitions), InfiniteRunner gravity/apex math,
  CameraFollowRunner dt lerp — correct as found.
- HTML shells: no duplicate ids in index/player/export; every
  script/link/import/fetch target resolves in-tree (the classic
  `AudioManager.js` load is correct — the file has no ESM syntax);
  all Vite static-copy sources and `package.json` `files` entries
  exist (after S54); README relative links resolve except the
  pass-1 documented set; `.github` templates valid.
- LightingPresetManager/EditorLighting wiring (methods called all
  exist; `window.LightComponent` is assigned before any click can
  occur) and ParticleTemplateManager guards/serialization.

## Removals disclosed (second pass)

- `js/export_template/index.html` — deleted (S52, orphaned).
- Dead first `gerarGenerico` in `movimentacao/GeradorScript.js` —
  913 lines deleted (S40, unreachable).
- Dead shadowed EditorPrincipal methods (`alternarModo`, `parar`,
  `salvarEstadoInicial`, `restaurarEstadoInicial`,
  `ativarFerramentaBrush` ×3 earlier copies) — deleted (S64,
  unreachable; live later definitions kept).
- ParticleEmitter textured tint `multiply`/`destination-in` block —
  removed (S23, erased other drawing).
- ItemComponent 0-size forced resize — removed (S22, mutated saves).
- EditorPrincipal anim-drop KillZone block — deleted (S67, threw).
- Duplicate translation key lines (S56), readmes/docs dead TOC and
  dead-link bullets (S58), bogus `PhysicsComponent` factory branch
  (S61).
- Build artifacts from verification (`dist/`, `node_modules/`,
  `package-lock.json`) were removed afterward, restoring the tree
  shape found at pass start (plus the fixes and new tests below).

## Unverified (plainly, second pass)

- No browser run and no emulator (per brief). Editor panel fixes
  (S59–S76) and `player.html` (S51) were verified by `node --check`,
  headless unit tests where a harness exists (HistoryManager,
  AssetManager), static greps for invariants (exactly one surviving
  definition per de-duplicated method), and the Vite build — not by
  clicking the editor. Pixel-level rendering was not eyeballed.
- `EditorPrincipal.js` is 7,164 lines pre-pass (now ~6,650 after
  S64); it was audited by targeted traces of the touched paths, not
  line-by-line. The inline export template was checked against the
  synced `export/bin/` set and the committed `export/index.html`.
- Sample projects (`project.json`, `demo_game.json`) were not loaded
  into a running game; serialization changes are pinned by
  round-trip unit tests.

## Verification commands (exact, second pass)

```
npm test                  # 108 pass, 0 fail (45 baseline + 63 new:
                          #   tests/second-pass-core.test.js 43,
                          #   tests/second-pass-movement.test.js 20)
node --check <each .js>   # 104 files, 0 failures
npm install && npm run build   # success (vite 7.3.8, 44 modules,
                          #   dist ~564kB bundle), then cleaned
node check_build.js       # PASS script / PASS css, exit 0 after build;
                          #   exit 1 with dist missing (pinned by test)
export/bin drift          # cmp every bin file vs source: no drift
```

---

# Third pass (targeted: buildability, README accuracy, file-loading security)

Scope per plan lane 4: only clean-checkout buildability, README
accuracy, and security of file-loading paths. Pass 1–2 items were not
redone; pass-1/pass-2 found-not-fixed entries are restated only where
this pass re-verified them. Every fix below was reproduced against
the pre-fix tree (probe script `/tmp/pass3_probe.mjs`: 4 FAILs before,
all OK after; the new pin tests also fail 9/9 on a pristine copy and
pass on the fixed tree).

## Fixes

- **T1. Project names executed as HTML in the editor (security).**
  S69 escaped names in `log()` and the asset/audio/particle/animation
  panels, but `EditorPrincipal` itself interpolated project-file
  strings raw into `innerHTML` at ~30 sites. The hierarchy tree was
  the worst: entity names (`EditorPrincipal.js` former line 2198) and
  folder names (2100) render on every project load, so a crafted
  project with `<img src=x onerror=…>` as an entity name ran script
  in the editor origin as soon as the victim opened the file — before
  any Play decision (script components, by design, only run in Play).
  Added a module-scope `escHtml()` helper (line 44; escapes `&<>"'`,
  `null/undefined → ''`) and routed every project-derived
  interpolation through it: hierarchy (entity/folder names),
  properties-panel header (`ent.nome/id/tipo/cor` attributes),
  component-section titles/ids (covers script `displayName` + map
  key), all asset/template/animation `<option>` templates (id +
  name), dialogue speaker/text, item id + pickup message, script
  name/key/`data-*` attributes and script-property values in both
  field renderers, UI element names, asset picker, scene background
  color inputs, script-editor header, and the exported player's
  `<title>` (`config.nomeProjeto`). Internal literals (i18n titles,
  the static component catalog at former lines 5149/5168, numeric
  fields — see found-not-fixed) were left as-is. Diff-audited
  against a pristine copy: every changed line is an `escHtml` wrap
  plus the helper itself.

- **T2. Runtime `?game=` fetched arbitrary origins (security).**
  `js/Runtime.js` `init()` passed the `game` query parameter straight
  to `fetch()`. A link like `…?game=https://hostile/x.json` made an
  embedding page download — and then execute the scripts of — a
  project from any origin willing to send CORS headers. `init()` now
  rejects scheme URLs and protocol-relative URLs
  (`/^([a-z][a-z0-9+.-]*:|\/\/)/i`, line 131); relative same-origin
  paths (including the default `demo_game.json`) are unchanged. No
  in-tree page hosts Runtime (it is embedder library code, kept per
  S52), so this hardens downstream embedders at zero cost to them.

- **T3. README doc links 404 on GitHub (both languages).**
  Six relative links per README pointed at files that do not exist
  (`docs/MANUAL_DE_USO(.pt-BR).md`, `docs/PARTICLE_SYSTEM(.pt-BR).md`,
  `docs/tecnica/LIGHTING_SYSTEM(.pt-BR).md`, `docs/03_animacoes*`,
  `docs/04_scripting*`, `documentation/MANUAL_DE_USO.md`; documented
  in pass 1, never removed). A link checker now reports 0 dead
  relative links (was 12). The five dead "Specific Guides" bullets
  were removed in each README; the Tutorials closing line and the
  Support section (`/documentation`) now point at
  `docs/GAME_ENGINE_COMPLETA.pt-BR.md` / `docs/`, which exist.

- **T4. READMEs claimed sound was unimplemented.** Both READMEs
  listed "Sound/music system" (EN) / "Sistema de som/música" (PT) as
  unchecked roadmap items and omitted SoundComponent from the
  implemented list, while `SoundComponent` is implemented, wired in
  the editor (properties panel, factory, export template, player.html
  — S51/S61). Moved: `[x] **SoundComponent**` added to Implemented
  Components in both languages; roadmap line deleted. The other
  roadmap items were grep-verified absent (no auto-tiling,
  pathfinding, shaders, visual scripting, mobile controls,
  multiplayer, or plugin system in source).

- **T5. READMEs claimed zero external dependencies.** Both claimed
  "Zero/No external dependencies — 100% vanilla" (×2 each), while
  `index.html` loads JSZip 3.10.1 from cdnjs (without it, ZIP export
  logs `JSZip is not defined` and fails) and
  Vite is a devDependency. Reworded in both languages/locations:
  the engine core has no runtime dependencies; JSZip-via-CDN is used
  only for ZIP export; Vite is dev-only. No code change (vendoring
  JSZip is not a smallest-change fix; the failure is caught and
  logged by the export catch block).

- **T6. Quick Start told users to open `index.html` directly.**
  Step 2 said "Open `index.html`" with the local-server warning as a
  secondary note; via `file://` the editor cannot load (ES-module
  imports and `fetch('project.json')` are blocked). Step 2 now leads
  with serving the folder, and the closing "Start now by opening
  `index.html`" lines say the same. Both languages.

- **T7. No build/test instructions existed in either README.**
  `npm install` / `npm run dev` / `npm run build` / `npm test` went
  unmentioned (grep: zero hits). Added a short "Development build
  (optional)" subsection after Quick Start step 2 in both languages,
  stating the Node requirement and that the static path needs no
  install. Verified every command it names (see Verification).

- **T8. `engines.node` admitted Node 21, which Vite 7 refuses.**
  `package.json` said `>=20.19.0` (S54); installed Vite 7.3.8 declares
  `^20.19.0 || >=22.12.0`. Aligned to that exact range (pinned by
  test). npm only warns by default, so this is metadata truthfulness
  for the Node-21 user who would otherwise install-then-fail puzzled.

- **T9. "Last Update: December 2025"** → December 2026 in both
  READMEs (current date per session clock, Dec 2026).

## Checked and clean (third pass)

- **Clean checkout builds.** Simulated a fresh clone three ways:
  (a) `git init` + `git add -A` in a copy — all 159 files present in
  the tree are tracked-set (nothing needed is excluded by
  `.gitignore`; the patterns only match absent artifacts/backups);
  (b) fresh copy → `npm install` (30 packages) → `npm run build`
  (Vite 7.3.8, ✓ built ~0.85 s, 15 static-copy items) →
  `node check_build.js` PASS/PASS exit 0 → `npm test` green with and
  without `node_modules`; (c) `npm run dev` boots and prints its
  `/lumina/` URL on the fresh copy. Repeated after fixes on a second
  fresh copy: install/build/tests all green (117/117).
- **npm tarball** (`npm pack --dry-run`): 82 files; `index.html`,
  `main.js`, `css/`, `i18n/`, `js/` (S54 additions) all ship.
- **ZIP export paths**: every entry name in `exportarProjeto` is a
  hardcoded literal (`project.json`, `bin/<fixed list>`,
  `index.html`) — no asset/entity name reaches a zip path, so no
  zip-slip vector; the download filename is date-based. Fetch
  failures inside export are warn-only (already documented in
  pass 2; every listed file exists and is static-copied).
- **Other fetch/file paths**: `player.html` fetches a fixed
  `project.json`; `carregarDemo` has a single fixed caller
  (`demo_game.json`); file inputs are `accept`-hinted
  (image/audio/project JSON); no `eval`, string-timeout, or
  `document.write` anywhere in source (the single `new Function` is
  ScriptComponent's compile step). TilePalette builds options via
  `textContent`. The remaining S69 sites were re-read and are still
  escaped.
- **README code examples re-verified against source**: particle
  `aplicarPreset('fogo')` exists with a `fogo` preset; dialogue
  object-form API (pass-1 §12) matches; structure tree's single-file
  `sistemas/` is accurate; version badges match `package.json` 2.0.0.

## Found, not fixed (third pass, with mechanism)

- **Project scripts are code: `new Function(source)`**
  (`componentes/ScriptComponent.js:61`). Opening an untrusted project
  and pressing Play (or exporting/running its player) executes the
  project's script sources in the page origin. This is the engine's
  core feature (script editor, generated templates) and cannot be
  removed in a smallest-change pass; T1 removes the *silent* variant
  (execution on mere load, via names) so code now runs only on the
  explicit Play/export path a user chooses. Same trust model as
  opening any untrusted game-engine project.
- **Numeric property fields are not escaped in panel templates.**
  ~40 `value="${comp.campo}"` sites interpolate technically-numeric
  fields (`ent.largura`, offsets, volumes…). A crafted project can
  store strings there (`desserializar` mostly copies raw), so the
  breakout needs a non-number JSON value where a number belongs.
  T1 deliberately scoped to string-typed fields (the S69 threat
  class); wrapping the numeric sites with the same helper is the
  follow-up if the owner wants belt-and-braces. No reachable crash:
  `Math.round` sites already degrade to NaN→empty.
- **Script-source-derived strings in the panel** (SECTION_ header
  values at former line 3362, global-constant values) come from the
  project's own script source — i.e. from code the user already
  trusts to run in Play. Not separable from the script feature;
  `varValue` was escaped anyway as it shares the edited lines.
- **Internal catalog names unescaped** (component-picker `opt.nome`,
  former lines 5149/5168; `createComponentHtml` icon): static
  in-source literals plus i18n strings shipped in-tree. Trusted by
  construction.
- **Assets may carry remote URLs.** A project file can set an asset
  `source`/`texturaUrl` to an `http(s)` URL; the browser then
  requests it on load (Image/Audio decode only — no code execution,
  but an IP/UA beacon to the project author). Removing remote-asset
  support would break legitimately hosted assets; noted, not changed.
- **No lockfile (restated from pass 2).** `.gitignore` still ignores
  `package-lock.json`; a fresh clone resolves `vite ^7.3.0` at
  install time. Verified today it lands on working 7.3.8, but
  tomorrow's 7.x is unpinned. Owner decision (commit a lockfile or
  accept floating devDeps); not changed here.
- **`dist/` still excludes `player.html`/`project.json`/`demo_game.json`**
  (rollup input is `index.html` only) and the npm tarball omits
  `demo_game.json`, so the editor's Demo button fails gracefully
  (`alert('Falha ao carregar demo…')`) from an npm install; serving
  the repo root works. Deployment decisions, as in pass 2.
- **Pass-1/2 found-not-fixed items all remain** (dead `*_BROKEN/_OLD`
  paste methods, LightingSystem camera-transform inconsistency,
  Vite `/lumina/` base, SpriteComponent smoothing early returns,
  ScriptComponent non-primitive save drop, `Date.now()` ids
  elsewhere, death-freeze contract, `LoopJogo.definirFPS`, Engine
  listener teardown). T1 is
  additive to S69, not a re-do: S69 covered panels/log, T1 covers
  EditorPrincipal's own templates.

## Tests (third pass)

New `tests/pass3.test.js` (9 tests): engines range pin; every
relative README link resolves (both languages); no `documentation/`
links remain; SoundComponent implemented-vs-roadmap in both
languages; `escHtml` functional behavior (extracted from the shipped
source and executed); hierarchy + properties-panel + script-header
escaping invariants; Runtime `?game=` rejection for
`https://`/`//`/`data:` URLs with a recording fake `fetch`, plus a
relative-path positive control.

Exact results (Node v24.21.0):

- `npm test` → **117 pass, 0 fail** (108 baseline + 9 new).
- The 9 new pins run against a pristine pre-fix copy → **9 fail**
  (evidence each pin binds to its fix).
- `node --check` on every `.js` in the tree → **0 failures**.
- Fresh copy (no `node_modules`): `npm install` OK → `npm run build`
  ✓ (~0.85 s) → `check_build.js` PASS exit 0 → `npm test` 117/117.
  Copied tree's build artifacts stay out of the real tree (real tree
  has no `node_modules/`, `dist/`, or `package-lock.json`).

Changed files this pass: `editor/EditorPrincipal.js` (T1),
`js/Runtime.js` (T2), `package.json` (T8), `README.md`,
`README.pt-BR.md` (T3–T7, T9), `tests/pass3.test.js` (new), and this
appendix. No removals this pass except the dead README link
sentences/bullets in T3 (content preserved via repointing where an
equivalent target exists). `Runtime.js` is not in the `export/bin`
set, so no bin re-sync was needed; the bin-drift pin still passes.

## Unverified (plainly, third pass)

- No browser run (per brief). Escaping was verified by executing the
  shipped `escHtml` text headlessly, by source invariants, by the
  Vite build, and by syntax checks — not by clicking the editor.
  A name containing `&<>"'` now displays escaped in panels; values
  round-trip because the browser decodes entities in attribute
  values and text content.
- `npm install` again warned that esbuild's postinstall script was
  blocked by the sandbox allowScripts policy; Vite still built.
  A normal-environment fresh clone should reconfirm once.
- Node 21 behavior was not executed (only Node v24.21.0 exists here);
  T8 rests on Vite 7.3.8's own `engines` declaration.

## Verification commands (exact, third pass)

```
npm test                              # 117 pass, 0 fail
node --test tests/pass3.test.js       # 9 pass (9 fail on pre-fix tree)
node --check <each .js>               # 0 failures
npm install && npm run build          # in a fresh copy: success ~0.85s
node check_build.js                   # PASS/PASS exit 0 (fresh dist)
python3 <readme link checker>         # 0 dead relative links (was 12)
node /tmp/pass3_probe.mjs             # OK/OK after fixes (4 FAIL before)
```

---

# Fourth pass (performance + accessibility only)

Scope per order: new theme only — measurable per-frame waste and
unreachable controls. Pass 1–3 items were not redone. Every fix below
was measured or traced on the pre-fix tree first (probe
`/tmp/pass4_probe.mjs`, Node v24.21.0, stub contexts) and pinned by a
new test; candidates that did not clear the bar were left alone and
are listed under Found-not-fixed with their numbers. No layout,
content, or feature changes; no removals this pass.

## Fixes

### Performance

- **Perf-1. Tilemap redraw re-parsed every tile key every frame.**
  `TilemapComponent.desenhar` iterated `Object.entries(this.tiles)`
  (full allocation) and per tile ran `key.split(',').map(Number)` plus
  recomputed scale/viewport/margin/cull bounds that never change
  during the loop. At the shipped demo size (2,319 tiles in
  `project.json`/`demo_game.json`) the probe measured **2.09 ms/frame**
  for this call alone (~12% of a 60 fps budget, most tiles culled).
  Fix: hoist scale/size/zoom/viewport/margin/cull-edges above the
  loop, iterate `for…in`, parse the key with one `indexOf` + two
  `Number(slice)` (malformed no-comma keys keep the old NaN
  semantics), and `renderizar`'s non-empty check no longer allocates
  `Object.keys` for all tiles to count them. Draw calls are identical
  (behavior pin test compares the exact recorded call sequence).
  Probe after: **0.56 ms/call (3.7× faster)**. `export/bin` copy
  re-synced byte-for-byte.
- **Perf-2. SpriteComponent warned per sprite per frame.**
  `atualizar()` ran 60×/s/entity; both failure branches called
  `console.warn` unconditionally: no `window.editor.assetManager`
  (the root `player.html` path, which never sets `window.editor` —
  probe: **600 warns in 600 calls**; the shipped demo has 16 sprites,
  i.e. ~960 warns/s with the console open) and asset-id-not-found.
  Fix: warn-once flags (`_warnedNoAssetManager`,
  `_warnedAssetNotFound`); the asset sync itself still runs every
  frame, so a manager/asset appearing later still syncs — only the
  repeated warning is suppressed. Probe after: **1 warn in 600
  calls** (each branch). `export/bin` copy re-synced.

### Accessibility (unreachable or unnamed controls)

- **A11y-1. Create menu was hover-only.** `#btn-criar` had
  `role="button" tabindex="0"` but the dropdown opened only via
  `#btn-criar:hover` CSS (`display:none` otherwise removes the items
  from the tab order) and no keydown handler existed — keyboard
  users could focus "Criar" and never reach Player/NPC/Object/UI/
  Tilemap/Enemy creation. Fix: `#btn-criar:focus-within` shows the
  menu (Tab onto the button or any item keeps it open),
  `aria-haspopup`/`aria-label` on the trigger, and Enter/Space on
  the trigger focuses the first item (target-guarded so Enter on an
  item stays the native button click).
- **A11y-2. Sprite-editor upload area was click/drag only.**
  `#upload-area` (the sprite sheet modal's only upload trigger; the
  file input is `hidden`) had `onclick` + drag-drop but no
  `tabindex`/role/key handler. Fix: `tabindex="0" role="button"
  aria-label="Carregar sprite sheet"` + Enter/Space →
  `inputFile.click()` in `EditorSpriteSheet`.
- **A11y-3. Hierarchy tree was mouse-only.** Entity items, folder
  headers, and the folder +/× spans were click-only divs/spans — no
  keyboard path to entity selection existed at all (canvas selection
  is also mouse-only), and selection gates the properties panel and
  the Delete shortcut. Fix: `tabIndex=0` + Enter/Space on entity
  items (select), folder label (toggle open), subfolder/delete spans
  (synthetic `click()`, same handlers), the animation-list items
  (select) and their ✖ delete spans (with `stopPropagation` so the
  bubbled keydown doesn't also select the just-deleted animation),
  and the properties-panel component-remove ✖ spans
  (`tabindex`/`role`/`aria-label` in the template + keydown in the
  existing `forEach` wiring).
- **A11y-4. Icon-only buttons had no accessible name.** Toolbar and
  modal buttons whose entire label is an emoji/symbol (🔍 ✋ 🔨 ✨ 💡
  👁️ 🎯 🎵 🔊 ▶ ✖ ▼ + ✏️ 🧽 🧱 ✕) announced only the glyph;
  `title` tooltips are not a reliable name. Fix: `aria-label` on all
  of them in `index.html` (20 buttons, text taken from the existing
  titles) and on the dynamic-template equivalents
  (`btn-close-audio-editor`, `btn-close-lighting`, `btn-close-ui`,
  `btn-close-picker`, both `btn-del-hitbox` templates). The settings
  button already had an img `alt` and was left alone.
- **A11y-5. Visible labels were not associated with their inputs.**
  10 static `<label>`s in `index.html` (grid size, sprite frame
  w/h, anim FPS, frame w/h, offset x/y, draw w/h) sat next to their
  inputs with no `for` and no wrapping, so assistive tech announced
  bare edit fields. Fix: `for="…"` added to each (no visual change).
  The focusable game canvas also gained
  `aria-label="Área de edição e simulação do jogo"` (it had
  `tabindex="0"` but no name).

## Measured and left alone (did not clear the bar)

Probe `/tmp/pass4_probe.mjs` numbers, pre-fix tree:

- **CollisionComponent scene scans.** `atualizar()` runs three
  full-scene `filter` scans (`verificarColisaoMapa`,
  `verificarColisaoEntidades`, `verificarTriggers`) per collision
  entity per frame: **0.06 ms/frame at demo scale** (20 entities,
  16 colliders — the shipped scenes), 2.0 ms/frame at 200 entities.
  At real shipped scale it's noise; a real fix needs a broadphase or
  per-frame cached lists, and `engine.entidades` is mutated mid-frame
  (pickups, deaths) so a cache needs mutation invalidation at every
  direct-array site in the editor — not a smallest-change fix.
  Documented here with the numbers instead.
- **Editor per-frame sort.** `EditorPrincipal.renderizar` copies and
  sorts the entity list every frame (`[...listaEntidades].sort`),
  bypassing `Engine`'s lazy dirty-flag sort (its `renderizar` is
  replaced by binding, pass-1 §5 territory). Trivial at demo scale
  (20 entities); caching it needs invalidation at every
  push/splice/z-swap site in the 6,700-line editor, including the
  z-order buttons that swap the live array directly. Not changed.
- **`Engine.renderizar` component lookups.** 4× `obterComponente`
  (`Map.get`) per entity per frame for culling exceptions — same
  probe scale as above, sub-noise in shipped scenes. Not changed.

## Found, not fixed (fourth pass, with mechanism)

- **Canvas manipulation is still mouse-only by nature.** Click-select,
  drag-move, resize/rotate handles on the game canvas, tile-palette
  cell picking, animation frame picking on `canvas-anim-editor`, and
  drag-and-drop asset placement have no keyboard equivalents. A11y-3
  gives keyboard users selection → properties panel (numeric x/y,
  Delete) but no keyboard move/resize on canvas; that needs a mode
  design (e.g. arrow-key nudge), beyond a smallest-change pass.
- **Modals have no dialog semantics or focus management.** No
  `role="dialog"`/`aria-modal`, no initial focus, no trap, no
  focus-return on close. Contents are native `<button>`/`<input>` in
  DOM order, so they are Tab-operable today; adding semantics without
  focus handling would be cosmetic. Noted for a dedicated pass.
- **`aria-label`s are static pt-BR.** They match the existing
  `title` attributes (also pt-BR statics, except the three
  `data-i18n-title` buttons: audio manager, mute, play).
  `LanguageManager.updateDOM` re-translates `title` on language
  switch but not `aria-label`, so an English-mode screen reader
  hears pt-BR names for those buttons. Syncing them in
  `LanguageManager` is the follow-up; a static pt-BR name still
  beats the emoji glyph it replaced.
- **Player shells' canvases remain unnamed.** `player.html` /
  `export/index.html` `#game-canvas` has no `tabindex`/label. Game
  keyboard input is listened on `window` by `Engine`, so play works
  regardless of focus; a label alone would not make canvas-drawn
  gameplay screen-reader-operable. Left as-is.
- **JSZip CDN script is parser-blocking** (`index.html` head, no
  `async`/`defer`). `defer` would very likely be safe (nothing runs
  before module init clicks Export), but it's a host-page loading
  decision already documented in pass 3 (T5); not measured here, so
  not changed under "evidence first".
- **Pass 1–3 found-not-fixed items all remain** (dead `*_BROKEN/_OLD`
  paste methods, LightingSystem camera-transform inconsistency,
  `LoopJogo.definirFPS`, Engine listener teardown, death-freeze
  contract, Vite `/lumina/` base, no lockfile, `dist/` excluding
  `player.html`, project-scripts-are-code trust model). None were
  redone in this pass.

## Tests (fourth pass)

New `tests/pass4.test.js` (12 tests): sprite warn-once in both
branches (functional, counting `console.warn` over 240 updates) +
silent found-asset control; tilemap draw-call sequence pin
(visible drawn, missing-asset placeholder, off-screen culled —
identical before/after) + no-per-tile-parse invariant; dropdown
`:focus-within` + keydown invariants; upload-area tabindex/role +
keydown; hierarchy/animation/component-remove keyboard invariants;
static + dynamic icon-only-button accessible-name sweeps (generic
parse, not a button list); the 10 label associations; canvas name.

Exact results (Node v24.21.0):

- `npm test` → **129 pass, 0 fail** (117 baseline + 12 new).
- New tests on the pre-fix tree: **10 fail**, 2 pass by design (the
  found-asset control and the tilemap behavior pin, which pass
  before and after — they pin unchanged behavior, not the fix).
- `node --check` on every `.js` in the tree → **106 files, 0 failures**.
- Build: a fresh-copy build was attempted first but `/tmp` hit its
  disk quota mid-copy (host environment, unrelated to the tree), so
  the build ran in place instead: `npm install` OK (same esbuild
  postinstall warning as passes 1–3; Vite still runs) →
  `npm run build` ✓ built in ~0.9 s (44 modules, main bundle
  566 kB, chunk-size warning only, 15 static-copy items) →
  `node check_build.js` PASS script / PASS CSS, exit 0. `dist/`,
  `node_modules/`, `package-lock.json` removed afterward; `npm test`
  re-verified green (129/129) on the clean tree.

Changed files this pass: `componentes/TilemapComponent.js`,
`componentes/SpriteComponent.js` (+ their `export/bin/componentes/`
copies, re-synced — the bin-drift pin passes), `css/editor.css`,
`index.html`, `editor/EditorPrincipal.js`, `editor/EditorSpriteSheet.js`,
`editor/EditorAnimation.js`, `editor/EditorAudio.js`,
`editor/EditorLighting.js`, `tests/pass4.test.js` (new), and this
appendix. No removals.

## Unverified (plainly, fourth pass)

- No browser run and no screen reader (per brief). Keyboard paths
  were verified by tracing the handlers and by headless tests; the
  a11y attributes by parsing the shipped HTML/CSS/JS. Nobody has
  pressed Tab through the editor or listened to announcements —
  the `:focus-within` dropdown, Enter/Space handlers, and tree
  navigation should get one real-browser pass by the owner.
- Probe timings are headless stub-context numbers on this machine
  (Node, no real canvas rasterization); they measure the JS-side
  iteration/allocation work this pass removed, not GPU draw cost.
  The demo-scale collision/editor-sort items were left on those
  numbers — a browser profile on a 200-entity scene could revisit
  the collision conclusion.
- The in-place build (above) stands in for the usual fresh-copy
  build, which the `/tmp` quota blocked; the tree itself had no
  `node_modules/`/`dist/` when it ran, same as a fresh clone plus
  the fixes.

## Verification commands (exact, fourth pass)

```
npm test                              # 129 pass, 0 fail
node --test tests/pass4.test.js       # 12 pass (10 fail on pre-fix tree)
node --check <each .js>               # 106 files, 0 failures
node /tmp/pass4_probe.mjs             # warns 600->1; tilemap 2.09->0.56 ms/call
npm install && npm run build          # in place (see above): success ~0.9s
node check_build.js                   # PASS script / PASS css, exit 0
cmp <src> export/bin/<same>           # Tilemap/SpriteComponent byte-identical
```


