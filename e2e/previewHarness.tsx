// Test-only production bundle. This entry is absent from the application build.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { GenerationPreviewPanel } from "../src/components/generation/workspace/GenerationPreviewPanel";
import type { GeneratedDungeonCandidate } from "../src/application/generation/generationService";
import "../src/components/generation/workspace/workspace.css";
const root = createRoot(document.getElementById("root")!);
Object.assign(window, {
  mountPreview: async (candidate: GeneratedDungeonCandidate) => {
    const start = performance.now();
    flushSync(() =>
      root.render(
        <div className="generation-workspace">
          <GenerationPreviewPanel
            key={candidate.candidateId}
            candidate={candidate}
            audience="gm"
          />
        </div>,
      ),
    );
    await new Promise(requestAnimationFrame);
    return {
      renderMs: performance.now() - start,
      rooms: document.querySelectorAll("[data-room]").length,
    };
  },
});
