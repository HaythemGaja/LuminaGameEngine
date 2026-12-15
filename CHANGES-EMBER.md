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

