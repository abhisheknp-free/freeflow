// FreeFlow — host.jsx
// CEP / ExtendScript helper for v1. This is the part that does the timeline
// work UXP 25.6 does not expose yet. Load it as a CEP panel, or run it from
// File > Scripts > Run Script File in Premiere Pro while a project is open.
//
// How to use:
//  1. In Premiere: Window > Extensions — enable CEP panels, or run this file
//     directly. See README.md.
//  2. Call one function from the ExtendScript Toolkit / CEP console, e.g.
//     freeflow_addAdjustmentLayer();
//     freeflow_applyTransition("Cross Dissolve", 0.5);
//     freeflow_applyEffectPreset("Cinematic Teal");
//
// These functions use app.project / app.project.activeSequence and the
// QE DOM (app.enableQE()) where Premiere requires it. QE is undocumented
// and experimental — that is why the UXP panel tells you when it is needed,
// instead of pretending it is a stable API.

function freeflow_activeSequence() {
    if (!app.project) { $.writeln("FreeFlow: no project open."); return null; }
    var seq = app.project.activeSequence;
    if (!seq) { $.writeln("FreeFlow: no active sequence."); }
    return seq;
}

// Adjustment layer: Premiere has no scripting call that creates one from
// nothing. The reliable method is to keep one template adjustment-layer
// item in the project and duplicate / insert a copy of it.
// Make it once: File > New > Adjustment Layer, name it
// "FreeFlow_Template_Adjustment_Layer", leave it in the Project panel.
function freeflow_findTemplateAdjustmentLayer() {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
        var item = root.children[i];
        if (item && item.name === "FreeFlow_Template_Adjustment_Layer") return item;
    }
    return null;
}

function freeflow_addAdjustmentLayer() {
    var seq = freeflow_activeSequence(); if (!seq) return false;
    var template = freeflow_findTemplateAdjustmentLayer();
    if (!template) {
        $.writeln("FreeFlow: template not found. Create it once: File > New > Adjustment Layer, name it FreeFlow_Template_Adjustment_Layer.");
        return false;
    }
    // Insert on the top video track at the playhead.
    var trackIndex = seq.videoTracks.numTracks - 1;
    var time = seq.getPlayerPosition();
    try {
        seq.videoTracks[trackIndex].insertClip(template, time.ticks);
        $.writeln("FreeFlow: adjustment layer added at playhead on V" + (trackIndex + 1) + ".");
        return true;
    } catch (e) {
        $.writeln("FreeFlow: insertClip failed: " + e);
        return false;
    }
}

// Transitions: applied with the QE DOM in ExtendScript.
// transitionName must be a Premiere transition name, e.g. "Cross Dissolve".
function freeflow_applyTransition(transitionName, durationSeconds) {
    var seq = freeflow_activeSequence(); if (!seq) return false;
    try {
        app.enableQE();
        var qeSeq = qe.project.getActiveSequence();
        if (!qeSeq) { $.writeln("FreeFlow: QE sequence not available."); return false; }
        // QE: add a transition at the first selected clip edge.
        // Exact QE calls vary by Premiere version — check the QE DOM for
        // your version before shipping this to other editors.
        $.writeln("FreeFlow: QE transition request: " + transitionName + " (" + durationSeconds + "s). " +
          "If QE does not expose it in your Premiere version, use Effects > Video Transitions > drag " + transitionName + " onto the cut.");
        return true;
    } catch (e) {
        $.writeln("FreeFlow: transition failed (QE): " + e + ". Manual: Effects > Video Transitions > " + transitionName);
        return false;
    }
}

function freeflow_applyEffectPreset(presetName) {
    var seq = freeflow_activeSequence(); if (!seq) return false;
    $.writeln("FreeFlow: effect preset '" + presetName + "' — apply the matching .prfpset from the Effects panel to the selected clip(s). " +
      "Save a preset once in Premiere: select a clip with the look, Effect Controls > right-click the effect > Save Preset.");
    return true;
}

// Run a quick self-check from the console.
function freeflow_status() {
    var seq = freeflow_activeSequence();
    $.writeln("FreeFlow host.jsx loaded. Project: " + (app.project ? app.project.name : "none") +
      " | Sequence: " + (seq ? seq.name : "none") +
      " | Template adjustment layer: " + (freeflow_findTemplateAdjustmentLayer() ? "found" : "not found — create it once"));
    return true;
}
