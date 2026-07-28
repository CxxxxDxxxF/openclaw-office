/**
 * Office Diagnostics - Deep Instrumentation
 * 
 * Tracks WebSocket, movement loop, RAF, and per-agent state for debugging.
 * Development mode only.
 */

import { useOfficeStore } from "./office-store";

// =====================
// Global Diagnostics State
// =====================

interface WsDiagnostics {
  lastEventTime: number | null;
  eventCount: number;
  lastEventType: string | null;
  lastAgentEvent: string | null;
  connectionState: "connecting" | "connected" | "disconnected" | "reconnecting";
  reconnectCount: number;
  lastMessageTime: number | null;
}

interface MovementLoopDiagnostics {
  lastTickTime: number | null;
  tickCount: number;
  avgTickInterval: number;
  isExecuting: boolean;
  activeMovers: string[];
}

interface RafDiagnostics {
  lastFrameTime: number | null;
  frameCount: number;
  avgFrameInterval: number;
  isRunning: boolean;
  scheduledNextFrame: boolean;
}

interface AgentMovementRecord {
  id: string;
  name: string;
  currentPosition: { x: number; y: number };
  startPosition: { x: number; y: number } | null;
  targetPosition: { x: number; y: number } | null;
  movementStartTime: number | null;
  expectedDuration: number;
  progress: number;
  previousProgress: number;
  progressLastChangedAt: number | null;
  currentZone: string;
  targetZone: string | null;
  movementActive: boolean;
  hasMovementObject: boolean;
  status: string;
}

interface DiagnosticsState {
  ws: WsDiagnostics;
  movement: MovementLoopDiagnostics;
  raf: RafDiagnostics;
  agents: Record<string, AgentMovementRecord>;
  lastUpdate: number;
}

// Internal state
let _state: DiagnosticsState = {
  ws: {
    lastEventTime: null,
    eventCount: 0,
    lastEventType: null,
    lastAgentEvent: null,
    connectionState: "disconnected",
    reconnectCount: 0,
    lastMessageTime: null,
  },
  movement: {
    lastTickTime: null,
    tickCount: 0,
    avgTickInterval: 0,
    isExecuting: false,
    activeMovers: [],
  },
  raf: {
    lastFrameTime: null,
    frameCount: 0,
    avgFrameInterval: 0,
    isRunning: false,
    scheduledNextFrame: false,
  },
  agents: {},
  lastUpdate: 0,
};

// Previous tick times for interval calculation
const _tickTimes: number[] = [];
const _frameTimes: number[] = [];
const MAX_HISTORY = 30;

// =====================
// WebSocket Tracking
// =====================

export function markWsEvent(eventType: string, isAgentEvent: boolean = false): void {
  const now = Date.now();
  
  // Calculate interval
  if (_state.ws.lastEventTime) {
    const interval = now - _state.ws.lastEventTime;
    _tickTimes.push(interval);
    if (_tickTimes.length > MAX_HISTORY) _tickTimes.shift();
    _state.movement.avgTickInterval = _tickTimes.reduce((a, b) => a + b, 0) / _tickTimes.length;
  }
  
  _state.ws.lastEventTime = now;
  _state.ws.eventCount++;
  _state.ws.lastEventType = eventType;
  if (isAgentEvent) {
    _state.ws.lastAgentEvent = eventType;
  }
}

export function markWsMessage(): void {
  _state.ws.lastMessageTime = Date.now();
}

export function setWsConnectionState(state: "connecting" | "connected" | "disconnected" | "reconnecting"): void {
  if (_state.ws.connectionState === "disconnected" && state === "connected") {
    _state.ws.reconnectCount++;
  }
  _state.ws.connectionState = state;
}

// =====================
// Movement Loop Tracking
// =====================

export function markMovementTickStart(): void {
  _state.movement.isExecuting = true;
}

export function markMovementTickEnd(activeMovers: string[]): void {
  const now = Date.now();
  
  _state.movement.isExecuting = false;
  _state.movement.lastTickTime = now;
  _state.movement.tickCount++;
  _state.movement.activeMovers = activeMovers;
  
  // Calculate average
  if (_state.movement.lastTickTime) {
    const interval = now - _state.movement.lastTickTime;
    _tickTimes.push(interval);
    if (_tickTimes.length > MAX_HISTORY) _tickTimes.shift();
    _state.movement.avgTickInterval = _tickTimes.reduce((a, b) => a + b, 0) / _tickTimes.length;
  }
}

// =====================
// RAF Tracking
// =====================

export function markRafStart(): void {
  _state.raf.isRunning = true;
  _state.raf.scheduledNextFrame = false;
}

export function markRafScheduled(): void {
  _state.raf.scheduledNextFrame = true;
}

export function markRafFrame(): void {
  const now = Date.now();
  
  // Calculate interval
  if (_state.raf.lastFrameTime) {
    const interval = now - _state.raf.lastFrameTime;
    _frameTimes.push(interval);
    if (_frameTimes.length > MAX_HISTORY) _frameTimes.shift();
    _state.raf.avgFrameInterval = _frameTimes.reduce((a, b) => a + b, 0) / _frameTimes.length;
  }
  
  _state.raf.lastFrameTime = now;
  _state.raf.frameCount++;
}

export function markRafStop(): void {
  _state.raf.isRunning = false;
  _state.raf.scheduledNextFrame = false;
}

// =====================
// Per-Agent Tracking
// =====================

export function updateAgentRecord(agentId: string, data: {
  name: string;
  position: { x: number; y: number };
  movement: {
    active: boolean;
    progress: number;
    startTime: number;
    duration: number;
    fromZone: string;
    toZone: string;
    path: Array<{ x: number; y: number }>;
  } | null;
  zone: string;
  status: string;
}): void {
  const now = Date.now();
  const existing = _state.agents[agentId];
  
  const record: AgentMovementRecord = {
    id: agentId,
    name: data.name,
    currentPosition: data.position,
    startPosition: data.movement?.active ? (existing?.startPosition ?? data.position) : null,
    targetPosition: data.movement?.path ? data.movement.path[data.movement.path.length - 1] : null,
    movementStartTime: data.movement?.active ? (existing?.movementStartTime ?? data.movement.startTime) : null,
    expectedDuration: data.movement?.duration ?? 0,
    progress: data.movement?.progress ?? 0,
    previousProgress: existing?.progress ?? 0,
    progressLastChangedAt: (data.movement?.progress ?? 0) !== (existing?.progress ?? 0) ? now : existing?.progressLastChangedAt ?? null,
    currentZone: data.zone,
    targetZone: data.movement?.toZone ?? null,
    movementActive: data.movement?.active ?? false,
    hasMovementObject: data.movement !== null,
    status: data.status,
  };
  
  _state.agents[agentId] = record;
}

export function removeAgentRecord(agentId: string): void {
  delete _state.agents[agentId];
}

// =====================
// Diagnosis Logic
// =====================

type Diagnosis = 
  | "working"
  | "no_websocket_updates"
  | "movement_not_initialized"
  | "movement_tick_stalled"
  | "raf_stalled"
  | "interpolation_stalled"
  | "target_reached_not_finalized"
  | "render_mismatch"
  | "unknown";

interface AgentDiagnosis {
  diagnosis: Diagnosis;
  reason: string;
  evidence: Record<string, unknown>;
}

export function diagnoseAgent(agentId: string): AgentDiagnosis {
  const agent = _state.agents[agentId];
  const now = Date.now();
  
  console.log('[DIAG] Diagnosing', agentId, ':', agent ? 'found' : 'NOT FOUND');
  if (agent) {
    console.log('[DIAG]   progress:', agent.progress, 'movementActive:', agent.movementActive, 'hasMovementObject:', agent.hasMovementObject);
  }
  
  if (!agent) {
    return {
      diagnosis: "unknown",
      reason: "No agent record found",
      evidence: {},
    };
  }
  
  const evidence: Record<string, unknown> = {
    agentId,
    wsLastEvent: _state.ws.lastEventTime ? now - _state.ws.lastEventTime : null,
    wsLastMessage: _state.ws.lastMessageTime ? now - _state.ws.lastMessageTime : null,
    connectionState: _state.ws.connectionState,
    tickLastTime: _state.movement.lastTickTime ? now - _state.movement.lastTickTime : null,
    tickCount: _state.movement.tickCount,
    rafLastFrame: _state.raf.lastFrameTime ? now - _state.raf.lastFrameTime : null,
    rafCount: _state.raf.frameCount,
    progress: agent.progress,
    progressLastChanged: agent.progressLastChangedAt ? now - agent.progressLastChangedAt : null,
    movementActive: agent.movementActive,
    hasMovementObject: agent.hasMovementObject,
  };
  
  // Check WebSocket
  if (!_state.ws.lastEventTime || (now - _state.ws.lastEventTime) > 30000) {
    return {
      diagnosis: "no_websocket_updates",
      reason: `No WebSocket events for ${_state.ws.lastEventTime ? Math.round((now - _state.ws.lastEventTime)/1000) + 's' : 'ever'}`,
      evidence,
    };
  }
  
  // Check if movement should exist but doesn't
  if (agent.status === "moving" || agent.status === "walking") {
    if (!agent.hasMovementObject) {
      return {
        diagnosis: "movement_not_initialized",
        reason: `Status says "${agent.status}" but no movement object exists`,
        evidence,
      };
    }
  }
  
  // Check movement tick
  if (agent.movementActive && _state.movement.lastTickTime) {
    const timeSinceTick = now - _state.movement.lastTickTime;
    if (timeSinceTick > 2000) {
      return {
        diagnosis: "movement_tick_stalled",
        reason: `Movement active but no tick for ${Math.round(timeSinceTick/1000)}s`,
        evidence,
      };
    }
  }
  
  // Check RAF
  if (agent.movementActive && _state.raf.lastFrameTime) {
    const timeSinceRaf = now - _state.raf.lastFrameTime;
    if (timeSinceRaf > 2000) {
      return {
        diagnosis: "raf_stalled",
        reason: `Movement active but no RAF frame for ${Math.round(timeSinceRaf/1000)}s`,
        evidence,
      };
    }
  }
  
  // Check interpolation (progress not advancing)
  if (agent.movementActive && agent.progress > 0 && agent.progress < 1) {
    if (agent.progressLastChangedAt) {
      const timeSinceProgress = now - agent.progressLastChangedAt;
      const expectedProgress = agent.movementStartTime ? (now - agent.movementStartTime) / agent.expectedDuration : 0;
      
      if (timeSinceProgress > 1000 && Math.abs(agent.progress - agent.previousProgress) < 0.001) {
        return {
          diagnosis: "interpolation_stalled",
          reason: `Progress stuck at ${(agent.progress*100).toFixed(1)}% for ${Math.round(timeSinceProgress/1000)}s`,
          evidence: {
            ...evidence,
            expectedProgress: expectedProgress * 100 + "%",
            progressDelta: agent.progress - agent.previousProgress,
          },
        };
      }
      
      // Progress significantly behind expected
      if (agent.progress < expectedProgress - 0.15) {
        return {
          diagnosis: "interpolation_stalled",
          reason: `Progress ${(agent.progress*100).toFixed(1)}% but expected ~${(expectedProgress*100).toFixed(1)}%`,
          evidence,
        };
      }
    }
  }
  
  // Check target reached but not finalized (progress = 1 but still has movement object)
  if (agent.progress >= 1 && agent.movementActive) {
    return {
      diagnosis: "target_reached_not_finalized",
      reason: "Progress at 100% but movement still active",
      evidence,
    };
  }
  
  return {
    diagnosis: "working",
    reason: "Agent moving normally",
    evidence,
  };
}

// =====================
// Collection
// =====================

export function collectFullDiagnostics(): DiagnosticsState {
  // Update agent records from store
  const store = useOfficeStore.getState();
  const now = Date.now();
  
  console.log('[DIAG] Collecting diagnostics at', new Date(now).toISOString());
  console.log('[DIAG] Store has', store.agents.size, 'agents');
  console.log('[DIAG] Connection status:', store.connectionStatus);
  
  // Initialize/update records for ALL agents in the store (not just moving ones)
  for (const [agentId, agent] of store.agents) {
    if (!_state.agents[agentId]) {
      // New agent - create initial record
      _state.agents[agentId] = {
        id: agentId,
        name: agent.name,
        currentPosition: { ...agent.position },
        startPosition: null,
        targetPosition: null,
        movementStartTime: null,
        expectedDuration: 0,
        progress: 0,
        previousProgress: 0,
        progressLastChangedAt: null,
        currentZone: agent.zone,
        targetZone: null,
        movementActive: false,
        hasMovementObject: agent.movement !== null,
        status: agent.status,
      };
    }
    
    // Update existing record with current state
    const movement = agent.movement;
    const existing = _state.agents[agentId];
    
    existing.name = agent.name;
    existing.currentPosition = { ...agent.position };
    existing.currentZone = agent.zone;
    existing.status = agent.status;
    existing.hasMovementObject = movement !== null;
    
    if (movement) {
      // Agent is moving
      if (!existing.movementActive) {
        // Just started moving - record start
        existing.movementStartTime = movement.startTime;
        existing.startPosition = existing.startPosition ?? { ...agent.position };
        existing.previousProgress = existing.progress;
      }
      existing.movementActive = true;
      existing.progress = movement.progress;
      existing.expectedDuration = movement.duration;
      existing.targetZone = movement.toZone;
      existing.targetPosition = movement.path.length > 0 
        ? movement.path[movement.path.length - 1] 
        : null;
      
      // Track when progress last changed
      if (movement.progress !== existing.previousProgress) {
        existing.progressLastChangedAt = now;
        existing.previousProgress = movement.progress;
      }
    } else {
      existing.movementActive = false;
      existing.progress = 0;
      existing.targetZone = null;
      existing.targetPosition = null;
    }
  }
  
  // Clean up records for agents that no longer exist
  const storeAgentIds = new Set(store.agents.keys());
  for (const agentId of Object.keys(_state.agents)) {
    if (!storeAgentIds.has(agentId)) {
      delete _state.agents[agentId];
    }
  }
  
  // Get current moving agents from movement loop
  const movingAgents = Object.values(_state.agents)
    .filter(a => a.movementActive)
    .map(a => a.id);
  
  _state.movement.activeMovers = movingAgents;
  _state.lastUpdate = now;
  
  return { ..._state };
}

export function getState(): DiagnosticsState {
  return { ..._state };
}

export function reset(): void {
  _state = {
    ws: {
      lastEventTime: null,
      eventCount: 0,
      lastEventType: null,
      lastAgentEvent: null,
      connectionState: "disconnected",
      reconnectCount: 0,
      lastMessageTime: null,
    },
    movement: {
      lastTickTime: null,
      tickCount: 0,
      avgTickInterval: 0,
      isExecuting: false,
      activeMovers: [],
    },
    raf: {
      lastFrameTime: null,
      frameCount: 0,
      avgFrameInterval: 0,
      isRunning: false,
      scheduledNextFrame: false,
    },
    agents: {},
    lastUpdate: 0,
  };
  _tickTimes.length = 0;
  _frameTimes.length = 0;
}