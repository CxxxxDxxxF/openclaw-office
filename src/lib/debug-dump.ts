import { useOfficeStore } from "../store/office-store";
import { getState, diagnoseAgent } from "../store/office-diagnostics-deep";
import { writeFile } from "fs/promises";

let dumpInterval: ReturnType<typeof setInterval> | null = null;

export function startDiagnosticsDumper(intervalMs: number = 5000): void {
  if (dumpInterval) return;
  
  console.log('[DEBUG] Starting diagnostics dumper');
  
  dumpInterval = setInterval(async () => {
    try {
      const state = getState();
      const diagnoses: Record<string, unknown> = {};
      
      for (const agentId of Object.keys(state.agents)) {
        diagnoses[agentId] = diagnoseAgent(agentId);
      }
      
      const dump = {
        timestamp: new Date().toISOString(),
        connectionStatus: useOfficeStore.getState().connectionStatus,
        global: {
          ws: state.ws,
          movement: state.movement,
          raf: state.raf,
        },
        agents: state.agents,
        diagnoses,
      };
      
      await writeFile('/tmp/office-diagnostics.json', JSON.stringify(dump, null, 2));
    } catch (e) {
      console.error('[DEBUG] Dump error:', e);
    }
  }, intervalMs);
}

export function stopDiagnosticsDumper(): void {
  if (dumpInterval) {
    clearInterval(dumpInterval);
    dumpInterval = null;
  }
}
