# FreeFlow — 1-click plugin for Premiere Pro

![FreeFlow banner](docs/banner.png)

![FreeFlow demo](docs/demo.gif)

![FreeFlow panel preview](docs/panel-preview.png)

By Abhishek NP (Free). One panel for text, effects, transitions, saved adjustment layers, and shortcuts.

## What it does

- **Text (1-click, still editable):** Type your text, tap a style. It imports your `.mogrt` and puts it on the timeline. Edit the text, font, size and colour after in Essential Graphics — nothing is locked.
- **Effects:** Tap a look, it applies to the selected clip(s).
- **Transitions:** Tap a transition, pick a duration, it goes on the selected cut.
- **My Library — saved adjustment layers:** Make a look once, save it, reuse it in every new project.
- **Shortcuts:** Big buttons for Add Adjustment Layer, Add Text, Add Transition, Save Look, Duplicate, Ripple Delete, Export Frame, Safe Margins.

## Adjustment layers, honestly

Premiere has no scripting call that creates a blank adjustment layer from nothing. Real plugins work around it, and so does FreeFlow v1:

1. In Premiere, do it **once**: File > New > Adjustment Layer. Name it `FreeFlow_Template_Adjustment_Layer`. Leave it in the Project panel.
2. Add your Lumetri / grain to it, and in the FreeFlow panel go to My Library > type a name > **Save selected adjustment layer**.
3. In your next project, import that template item once (or keep it in a starter project template), then in FreeFlow tap your saved look. It inserts a copy on the top video track at the playhead.

To make a look a true Premiere preset as well: select the adjustment layer, Effect Controls > right-click Lumetri > Save Preset. Keep the `.prfpset` file in this plugin folder.

## Text, honestly

Premiere does not expose a supported scripting API to create a text / caption clip directly from raw text. So text in FreeFlow v1 is `.mogrt` based:

1. Make your text style once in Essential Graphics, export it as a Motion Graphics Template (`.mogrt`).
2. Put the file in `freeflow-plugin/mogrts/` with the exact name in `presets.json`, e.g. `Reel-Title-Bold.mogrt`.
3. In the panel, type your text and tap the style. Edit it after in Essential Graphics.

Starter `.mogrt` files are not included — make your first 3 from your own best titles, they will be better than generic ones.

## Install (UXP, Premiere Pro 25.6+)

1. Install **UXP Developer Tool** from Adobe Creative Cloud.
2. In UXP Developer Tool: Add Plugin > pick this `freeflow-plugin` folder > Load.
3. In Premiere Pro: Window > UXP Plugins > FreeFlow. Dock it next to Effects.
4. Open a project and a sequence, then tap **↻ Project** in the panel.

## Install the timeline helper (optional, v1)

`host.jsx` does the transition / adjustment-layer insert work that UXP 25.6 does not expose yet.

- In Premiere: File > Scripts > Run Script File > pick `host.jsx`, or load it as a CEP panel.
- In the console, try `freeflow_status()` then `freeflow_addAdjustmentLayer()`.

If you only use the UXP panel, the panel will tell you the manual step in Premiere instead of failing silently.

## Files

- `manifest.json` — UXP plugin manifest, Premiere Pro 25.6+, panel entrypoint
- `index.html` / `styles.css` / `main.js` — the panel UI and logic
- `presets.json` — all text / effects / transitions / shortcuts / starter looks. Edit this to add your own.
- `host.jsx` — ExtendScript / QE helper for timeline work
- `mogrts/` — put your exported `.mogrt` files here (create this folder)

## Add your own preset

Edit `presets.json` and add an entry. Example — a new text style:

```json
{
  "id": "my-hook",
  "name": "My Hook",
  "desc": "What it looks like.",
  "font": "Inter Bold",
  "size": 88,
  "mogrt": "My-Hook.mogrt"
}
```

Reload the plugin in UXP Developer Tool. It appears in the panel straight away.

## Shortcuts in the panel

Add Adjustment Layer — Alt + A · Add Text — Alt + T · Add Cross Dissolve — Alt + D · Save Look — Alt + S · Duplicate — Alt + Drag · Ripple Delete — Shift + Delete · Export Frame — Ctrl + Shift + E · Safe Margins — Alt + M

Set the same keys in Premiere: Edit > Keyboard Shortcuts.

## Packaging to share / sell

In UXP Developer Tool: select FreeFlow > Package > creates a `.ccx` file. Share that file, or submit it to Adobe Exchange. The website in this project is the download page for it.

## Version

v1.2.0 — working UXP panel with real 1-click effects and honest fallbacks where Premiere's API has limits (Lumetri values are not auto-set yet and Transform zoom keyframes are manual).

## Roadmap

- Real `.mogrt` text pack and `.prfpset` preset pack
- True 1-click parameter setting as Adobe exposes more of the Premiere UXP API
- Saved adjustment-layer looks reusable across projects
- Community presets in `presets.json`

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE). Free for editors to use, study and improve.
FreeFlow 
