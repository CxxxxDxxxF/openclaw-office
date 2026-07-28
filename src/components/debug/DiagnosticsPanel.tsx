/**
 * Office Diagnostics Panel - Deep Instrumentation
 * 
 * Shows real-time movement diagnostics in the UI.
 * Only renders in development mode.
 */

import { useState, useEffect } from "react";
import { useOfficeStore } from "../store/office-store";
import { 
  collectFullDiagnostics, 
  diagnoseAgent, 
  getState,
  type DiagnosticsState,
  type AgentDiagnosis 
} from "../../store/office-diagnostics-deep";

// Debug function to move all agents to meeting
function moveAllToMeeting() {
  const store = useOfficeStore.getState();
  const meetingPositions = [
    { x: 800, y: 300 },
    { x: 800, y: 350 },
    { x: 800, y: 400 },
    { x: 800, y: 450 },
    { x: 800, y: 500 },
  ];
  
  let i = 0;
  for (const [agentId, agent] of store.agents) {
    if (!agent.isPlaceholder && agent.zone !== "meeting") {
      store.moveToMeeting(agentId, meetingPositions[i % meetingPositions.length]);
      i++;
    }
  }
  console.log("[DIAG] Moved", i, "agents to meeting");
}

function formatMs(ms: number | null): string {
  if (ms === null) return "N/A";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms/1000).toFixed(1)}s`;
  return `${(ms/60000).toFixed(1)}m`;
}

function ConnectionIndicator({ state }: { state: DiagnosticsState["ws"] }) {
  const now = Date.now();
  const lastEvent = state.lastEventTime ? now - state.lastEventTime : null;
  const lastMessage = state.lastMessageTime ? now - state.lastMessageTime : null;
  
  let color = "#22c55e"; // green
  let text = "Connected";
  
  if (state.connectionState === "connecting") {
    color = "#eab308"; // yellow
    text = "Connecting";
  } else if (state.connectionState === "disconnected") {
    color = "#ef4444"; // red
    text = "Disconnected";
  } else if (state.connectionState === "reconnecting") {
    color = "#f97316"; // orange
    text = "Reconnecting";
  } else if (lastEvent && lastEvent > 30000) {
    color = "#f97316"; // orange - stale
    text = "Stale";
  }
  
  return (
    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
      <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: color }} />
      <span>{text}</span>
      <span style={{ color: "#888", fontSize: "10px" }}>
        (evt: {formatMs(lastEvent)}, msg: {formatMs(lastMessage)})
      </span>
    </div>
  );
}

function MovementLoopIndicator({ state }: { state: DiagnosticsState["movement"] }) {
  const now = Date.now();
  const lastTick = state.lastTickTime ? now - state.lastTickTime : null;
  
  let color = "#22c55e";
  let text = "Healthy";
  
  if (state.isExecuting) {
    color = "#3b82f6"; // blue - running
    text = "Executing";
  } else if (lastTick && lastTick > 2000) {
    color = "#ef4444"; // red - stalled
    text = "Stalled";
  } else if (state.activeMovers.length > 0 && !lastTick) {
    color = "#f97316"; // orange
    text = "No ticks";
  }
  
  return (
    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
      <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: color }} />
      <span>{text}</span>
      <span style={{ color: "#888", fontSize: "10px" }}>
        (tick: {formatMs(lastTick)}, #{state.tickCount}, avg: {state.avgTickInterval.toFixed(0)}ms)
      </span>
    </div>
  );
}

function RafIndicator({ state }: { state: DiagnosticsState["raf"] }) {
  const now = Date.now();
  const lastFrame = state.lastFrameTime ? now - state.lastFrameTime : null;
  
  let color = "#22c55e";
  let text = "Running";
  
  if (state.isRunning) {
    color = "#3b82f6";
    text = "Active";
  } else if (lastFrame && lastFrame > 2000) {
    color = "#ef4444";
    text = "Stopped";
  }
  
  return (
    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
      <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: color }} />
      <span>{text}</span>
      <span style={{ color: "#888", fontSize: "10px" }}>
        (frame: {formatMs(lastFrame)}, #{state.frameCount}, avg: {state.avgFrameInterval.toFixed(0)}ms)
      </span>
    </div>
  );
}

function AgentCard({ 
  agentId, 
  diagnosis 
}: { 
  agentId: string; 
  diagnosis: AgentDiagnosis;
}) {
  const state = getState();
  const agent = state.agents[agentId];
  
  if (!agent) return null;
  
  const isStuck = diagnosis.diagnosis !== "working";
  
  return (
    <div
      style={{
        marginTop: "8px",
        padding: "8px",
        background: isStuck ? "#7f1d1d" : "#2d2d2d",
        borderRadius: "4px",
        borderLeft: isStuck ? "3px solid #ef4444" : "3px solid #22c55e",
      }}
    >
      <div style={{ fontWeight: "bold", color: "#fff", display: "flex", justifyContent: "space-between" }}>
        <span>{agent.name}</span>
        <span style={{ color: "#888", fontSize: "10px" }}>{agent.id.slice(0, 8)}</span>
      </div>
      <div style={{ fontSize: "10px", color: "#aaa", marginTop: "4px" }}>
        status: {agent.status} | zone: {agent.currentZone}
      </div>
      <div style={{ fontSize: "10px", color: "#888" }}>
        pos: ({agent.currentPosition.x.toFixed(0)}, {agent.currentPosition.y.toFixed(0)})
        {agent.targetZone && ` → ${agent.targetZone}`}
      </div>
      {agent.movementActive && (
        <div style={{ fontSize: "10px", color: "#3b82f6" }}>
          progress: {(agent.progress * 100).toFixed(1)}% 
          {agent.progressLastChangedAt && ` (stuck ${formatMs(Date.now() - agent.progressLastChangedAt)})`}
        </div>
      )}
      {isStuck && (
        <div style={{ color: "#ef4444", marginTop: "4px", fontSize: "10px" }}>
          ⚠ {diagnosis.reason}
        </div>
      )}
      <details style={{ marginTop: "4px" }}>
        <summary style={{ cursor: "pointer", fontSize: "10px", color: "#666" }}>
          Evidence
        </summary>
        <pre style={{ fontSize: "9px", color: "#888", overflow: "auto", maxHeight: "100px" }}>
          {JSON.stringify(diagnosis.evidence, (k, v) => {
            if (typeof v === "number" && v > 1000000000000) return formatMs(Date.now() - v);
            return v;
          }, 2)}
        </pre>
      </details>
    </div>
  );
}

export function DiagnosticsPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsState | null>(null);
  const [agentDiagnoses, setAgentDiagnoses] = useState<Record<string, AgentDiagnosis>>({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordingData, setRecordingData] = useState<Array<{t: number; progress: number; x: number; y: number; agentId: string}>>([]);
  const [recordStartTime, setRecordStartTime] = useState<number | null>(null);

  // Collect diagnostics periodically
  useEffect(() => {
    if (!isOpen) return;

    const collect = () => {
      const full = collectFullDiagnostics();
      setDiagnostics(full);
      
      // Diagnose each agent
      const diagnoses: Record<string, AgentDiagnosis> = {};
      for (const agentId of Object.keys(full.agents)) {
        diagnoses[agentId] = diagnoseAgent(agentId);
      }
      setAgentDiagnoses(diagnoses);
      
      // Record sample if recording
      if (isRecording && recordStartTime !== null) {
        const elapsed = Date.now() - recordStartTime;
        if (elapsed <= 10000) {
          // Sample all moving agents
          for (const agentId of Object.keys(full.agents)) {
            const agent = full.agents[agentId];
            if (agent.movementActive) {
              setRecordingData(prev => [...prev, {
                t: elapsed,
                progress: agent.progress,
                x: agent.currentPosition.x,
                y: agent.currentPosition.y,
                agentId,
              }]);
            }
          }
        } else {
          // Recording complete
          setIsRecording(false);
          console.log('[DIAG] Recording complete:', recordingData.length, 'samples');
        }
      }
    };

    collect();
    const interval = setInterval(collect, 1000);
    return () => clearInterval(interval);
  }, [isOpen]);

  if (import.meta.env.PROD) return null;

  const stuckCount = Object.values(agentDiagnoses).filter(d => d.diagnosis !== "working").length;
  const totalCount = Object.keys(agentDiagnoses).length;

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        style={{
          position: "fixed",
          bottom: "10px",
          right: "10px",
          zIndex: 9999,
          padding: "8px 12px",
          background: stuckCount > 0 ? "#ef4444" : "#22c55e",
          color: "white",
          border: "none",
          borderRadius: "4px",
          cursor: "pointer",
          fontSize: "12px",
          fontFamily: "monospace",
        }}
      >
        {diagnostics 
          ? `DIAG: ${stuckCount}/${totalCount} stuck` 
          : "DIAG"}
      </button>

      {isOpen && diagnostics && (
        <div
          style={{
            position: "fixed",
            bottom: "50px",
            right: "10px",
            width: "450px",
            maxHeight: "70vh",
            overflow: "auto",
            background: "#1e1e1e",
            color: "#ddd",
            padding: "12px",
            borderRadius: "8px",
            zIndex: 9999,
            fontSize: "11px",
            fontFamily: "monospace",
          }}
        >
          <div style={{ marginBottom: "12px", fontWeight: "bold", fontSize: "14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Movement Diagnostics</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => {
                  if (isRecording) {
                    setIsRecording(false);
                  } else {
                    setRecordingData([]);
                    setRecordStartTime(Date.now());
                    setIsRecording(true);
                  }
                }}
                style={{
                  padding: "4px 8px",
                  background: isRecording ? "#ef4444" : "#3b82f6",
                  color: "white",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontSize: "10px",
                }}
              >
                {isRecording ? "STOP" : "RECORD 10s"}
              </button>
              <button
                onClick={() => {
                  const blob = new Blob([JSON.stringify({
                    recording: recordingData,
                    diagnostics: diagnostics,
                    diagnoses: agentDiagnoses,
                  }, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `diagnostics-${Date.now()}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                disabled={recordingData.length === 0}
                style={{
                  padding: "4px 8px",
                  background: recordingData.length > 0 ? "#22c55e" : "#4b5563",
                  color: "white",
                  border: "none",
                  borderRadius: "4px",
                  cursor: recordingData.length > 0 ? "pointer" : "not-allowed",
                  fontSize: "10px",
                }}
              >
                EXPORT
              </button>
              <button
                onClick={() => moveAllToMeeting()}
                style={{
                  padding: "4px 8px",
                  background: "#8b5cf6",
                  color: "white",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontSize: "10px",
                }}
              >
                ALL TO MEETING
              </button>
            </div>
          </div>
          
          {/* Global Health */}
          <div style={{ 
            display: "grid", 
            gridTemplateColumns: "1fr 1fr 1fr", 
            gap: "8px",
            marginBottom: "12px",
            padding: "8px",
            background: "#2d2d2d",
            borderRadius: "4px"
          }}>
            <div>
              <div style={{ fontSize: "9px", color: "#888", marginBottom: "4px" }}>WebSocket</div>
              <ConnectionIndicator state={diagnostics.ws} />
            </div>
            <div>
              <div style={{ fontSize: "9px", color: "#888", marginBottom: "4px" }}>Movement Loop</div>
              <MovementLoopIndicator state={diagnostics.movement} />
            </div>
            <div>
              <div style={{ fontSize: "9px", color: "#888", marginBottom: "4px" }}>RAF</div>
              <RafIndicator state={diagnostics.raf} />
            </div>
          </div>
          
          {/* Summary */}
          <div style={{ 
            color: stuckCount > 0 ? "#ef4444" : "#22c55e",
            marginBottom: "12px",
            padding: "8px",
            background: stuckCount > 0 ? "#7f1d1d" : "#14532d",
            borderRadius: "4px"
          }}>
            Stuck: {stuckCount} / {totalCount} agents
            {diagnostics.movement.activeMovers.length > 0 && (
              <span style={{ marginLeft: "8px", color: "#3b82f6" }}>
                (moving: {diagnostics.movement.activeMovers.length})
              </span>
            )}
          </div>
          
          {/* Agent Cards */}
          {Object.keys(diagnostics.agents).map((agentId) => (
            <AgentCard 
              key={agentId} 
              agentId={agentId} 
              diagnosis={agentDiagnoses[agentId]} 
            />
          ))}
          
          {totalCount === 0 && (
            <div style={{ color: "#888", textAlign: "center", padding: "20px" }}>
              No agents connected yet
            </div>
          )}
        </div>
      )}
    </>
  );
}